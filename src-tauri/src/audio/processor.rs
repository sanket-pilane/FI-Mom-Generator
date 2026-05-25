use base64::{engine::general_purpose, Engine as _};
use cpal::traits::{DeviceTrait, StreamTrait};
use cpal::{Device, FromSample, Sample, SizedSample, StreamConfig, SupportedStreamConfig};
use std::collections::VecDeque;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{AppHandle, Emitter};

const TARGET_SAMPLE_RATE: u32 = 48_000;
const CHUNK_MS: usize = 100;
const MIC_NOISE_GATE_LEVEL: f32 = 0.002;

/// Original single-stream capture used on macOS (mic only).
pub fn build_and_run_stream(
    device: &Device,
    config: StreamConfig,
    app: AppHandle,
    is_running: Arc<Mutex<bool>>,
    sample_rate: u32,
    channels: u16,
) {
    let err_fn = |err| log::error!("Audio stream error: {err}");

    let chunk_size = TARGET_SAMPLE_RATE as usize * CHUNK_MS / 1000;
    let mut buffer = Vec::with_capacity(chunk_size);
    let mut previous_sample: Option<f32> = None;
    let mut resample_cursor = 0.0_f64;
    let resample_step = sample_rate as f64 / TARGET_SAMPLE_RATE as f64;
    let channel_count = channels.max(1) as usize;
    let app_clone = app.clone();
    let is_running_clone = is_running.clone();

    let stream = match device.build_input_stream(
        &config,
        move |data: &[f32], _: &cpal::InputCallbackInfo| {
            if !*is_running_clone.lock().unwrap() {
                return;
            }

            let mut mono_samples = Vec::with_capacity(data.len() / channel_count);
            for frame in data.chunks(channel_count) {
                let sum: f32 = frame.iter().copied().sum();
                mono_samples.push(sum / frame.len() as f32);
            }

            if mono_samples.is_empty() {
                return;
            }

            let mut source = Vec::with_capacity(mono_samples.len() + 1);
            if let Some(sample) = previous_sample {
                source.push(sample);
            }
            source.extend_from_slice(&mono_samples);

            if source.len() < 2 {
                previous_sample = mono_samples.last().copied();
                return;
            }

            while resample_cursor + 1.0 < source.len() as f64 {
                let index = resample_cursor.floor() as usize;
                let fraction = (resample_cursor - index as f64) as f32;
                let sample = source[index] + (source[index + 1] - source[index]) * fraction;
                buffer.push((sample * 32767.0).clamp(-32768.0, 32767.0) as i16);
                resample_cursor += resample_step;

                if buffer.len() >= chunk_size {
                    let byte_slice = unsafe {
                        std::slice::from_raw_parts(
                            buffer.as_ptr() as *const u8,
                            buffer.len() * std::mem::size_of::<i16>(),
                        )
                    };
                    let base64_str = general_purpose::STANDARD.encode(byte_slice);
                    let _ = app_clone.emit("audio-chunk", base64_str);
                    buffer.clear();
                }
            }

            resample_cursor -= (source.len() - 1) as f64;
            previous_sample = mono_samples.last().copied();
        },
        err_fn,
        None,
    ) {
        Ok(s) => s,
        Err(e) => {
            log::error!("Failed to build mic input stream: {e}");
            app.emit("audio-capture-error", format!("Microphone stream error: {e}")).ok();
            return;
        }
    };

    if let Err(e) = stream.play() {
        log::error!("Failed to play mic stream: {e}");
        app.emit("audio-capture-error", format!("Failed to start microphone: {e}")).ok();
        return;
    }

    while *is_running.lock().unwrap() {
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}

/// Captures audio from `device`, resamples to 48 kHz mono, and appends f32 samples
/// into a shared ring buffer. Used for both mic and WASAPI loopback on Windows.
/// Returns when `is_running` is set to false, or immediately if the stream cannot start.
pub fn build_collector_stream(
    device: &Device,
    config: SupportedStreamConfig,
    is_running: Arc<Mutex<bool>>,
    buffer: Arc<Mutex<VecDeque<f32>>>,
) {
    let sample_rate = config.sample_rate().0;
    let channels = config.channels();
    let sample_format = config.sample_format();
    let stream_config: StreamConfig = config.into();

    match sample_format {
        cpal::SampleFormat::F32 => build_collector_stream_for_format::<f32>(
            device,
            stream_config,
            is_running,
            buffer,
            sample_rate,
            channels,
        ),
        cpal::SampleFormat::I16 => build_collector_stream_for_format::<i16>(
            device,
            stream_config,
            is_running,
            buffer,
            sample_rate,
            channels,
        ),
        cpal::SampleFormat::U16 => build_collector_stream_for_format::<u16>(
            device,
            stream_config,
            is_running,
            buffer,
            sample_rate,
            channels,
        ),
        cpal::SampleFormat::I8 => build_collector_stream_for_format::<i8>(
            device,
            stream_config,
            is_running,
            buffer,
            sample_rate,
            channels,
        ),
        cpal::SampleFormat::U8 => build_collector_stream_for_format::<u8>(
            device,
            stream_config,
            is_running,
            buffer,
            sample_rate,
            channels,
        ),
        cpal::SampleFormat::I32 => build_collector_stream_for_format::<i32>(
            device,
            stream_config,
            is_running,
            buffer,
            sample_rate,
            channels,
        ),
        cpal::SampleFormat::U32 => build_collector_stream_for_format::<u32>(
            device,
            stream_config,
            is_running,
            buffer,
            sample_rate,
            channels,
        ),
        cpal::SampleFormat::F64 => build_collector_stream_for_format::<f64>(
            device,
            stream_config,
            is_running,
            buffer,
            sample_rate,
            channels,
        ),
        other => log::error!("Unsupported audio sample format: {other}"),
    }
}

fn build_collector_stream_for_format<T>(
    device: &Device,
    config: StreamConfig,
    is_running: Arc<Mutex<bool>>,
    buffer: Arc<Mutex<VecDeque<f32>>>,
    sample_rate: u32,
    channels: u16,
) where
    T: Sample + SizedSample + Send + 'static,
    f32: FromSample<T>,
{
    const MAX_SAMPLES: usize = 96_000; // 2 s at 48 kHz — prevents unbounded growth
    let resample_step = sample_rate as f64 / TARGET_SAMPLE_RATE as f64;
    let channel_count = channels.max(1) as usize;
    let mut resample_cursor = 0.0_f64;
    let mut previous_sample: Option<f32> = None;
    let is_running_clone = is_running.clone();

    let stream = match device.build_input_stream(
        &config,
        move |data: &[T], _: &cpal::InputCallbackInfo| {
            if !*is_running_clone.lock().unwrap() {
                return;
            }

            let mut mono = Vec::with_capacity(data.len() / channel_count);
            for frame in data.chunks(channel_count) {
                let sum: f32 = frame.iter().copied().map(f32::from_sample).sum();
                mono.push(sum / frame.len() as f32);
            }
            if mono.is_empty() {
                return;
            }

            let mut source = Vec::with_capacity(mono.len() + 1);
            if let Some(s) = previous_sample {
                source.push(s);
            }
            source.extend_from_slice(&mono);
            if source.len() < 2 {
                previous_sample = mono.last().copied();
                return;
            }

            let mut buf = buffer.lock().unwrap();
            while resample_cursor + 1.0 < source.len() as f64 {
                let i = resample_cursor.floor() as usize;
                let frac = (resample_cursor - i as f64) as f32;
                let s = source[i] + (source[i + 1] - source[i]) * frac;
                if buf.len() < MAX_SAMPLES {
                    buf.push_back(s);
                }
                resample_cursor += resample_step;
            }
            resample_cursor -= (source.len() - 1) as f64;
            previous_sample = mono.last().copied();
        },
        |err| log::error!("Audio stream error: {err}"),
        None,
    ) {
        Ok(s) => s,
        Err(e) => {
            log::error!("Failed to build audio stream: {e}");
            return;
        }
    };

    if let Err(e) = stream.play() {
        log::error!("Failed to play audio stream: {e}");
        return;
    }

    while *is_running.lock().unwrap() {
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}

/// Timer-based mixer/emitter for Windows. Runs every CHUNK_MS milliseconds,
/// drains `mic_buf` and `loopback_buf`, mixes them, and emits an "audio-chunk" event.
/// If one buffer is empty (stream failed), the other is emitted with silence filled in.
pub fn run_mixer_emitter(
    app: AppHandle,
    is_running: Arc<Mutex<bool>>,
    mic_buf: Arc<Mutex<VecDeque<f32>>>,
    loopback_bufs: Arc<Mutex<Vec<Arc<Mutex<VecDeque<f32>>>>>>,
    mic_muted: Arc<AtomicBool>,
    system_muted: Arc<AtomicBool>,
) {
    let chunk_size = TARGET_SAMPLE_RATE as usize * CHUNK_MS / 1000;
    let mut level_tick = 0usize;

    while *is_running.lock().unwrap() {
        std::thread::sleep(std::time::Duration::from_millis(CHUNK_MS as u64));

        let mut mic = mic_buf.lock().unwrap();
        let loopback_sources = loopback_bufs.lock().unwrap().clone();
        let mut loopbacks = loopback_sources
            .iter()
            .map(|buf| buf.lock().unwrap())
            .collect::<Vec<_>>();

        // Skip if both buffers are completely empty (streams not yet started)
        if mic.is_empty() && loopbacks.iter().all(|lb| lb.is_empty()) {
            continue;
        }

        let mic_muted = mic_muted.load(Ordering::Relaxed);
        let system_muted = system_muted.load(Ordering::Relaxed);
        let mut raw_mic_energy = 0.0_f32;
        let mic_samples = (0..chunk_size)
            .map(|_| {
                let sample = mic.pop_front().unwrap_or(0.0);
                raw_mic_energy += sample * sample;
                sample
            })
            .collect::<Vec<_>>();
        let raw_mic_level = (raw_mic_energy / chunk_size as f32).sqrt();
        let gate_mic = !mic_muted && raw_mic_level < MIC_NOISE_GATE_LEVEL;

        let mut mic_energy = 0.0_f32;
        let mut loopback_energy = 0.0_f32;
        let mixed: Vec<i16> = mic_samples
            .into_iter()
            .map(|sample| {
                let m = if mic_muted || gate_mic { 0.0 } else { sample };
                let mut l = 0.0_f32;
                for lb in loopbacks.iter_mut() {
                    l += lb.pop_front().unwrap_or(0.0);
                }
                if system_muted {
                    l = 0.0;
                }
                mic_energy += m * m;
                loopback_energy += l * l;
                (m, l)
            })
            .flat_map(|(m, l)| {
                let left = (m.clamp(-1.0, 1.0) * 32767.0) as i16;
                let right = (l.clamp(-1.0, 1.0) * 32767.0) as i16;
                vec![left, right]
            })
            .collect();
        let mic_level = (mic_energy / chunk_size as f32).sqrt();
        let loopback_level = (loopback_energy / chunk_size as f32).sqrt();
        drop(mic);
        drop(loopbacks);

        let byte_slice = unsafe {
            std::slice::from_raw_parts(
                mixed.as_ptr() as *const u8,
                mixed.len() * std::mem::size_of::<i16>(),
            )
        };
        let _ = app.emit("audio-chunk", general_purpose::STANDARD.encode(byte_slice));

        level_tick = level_tick.wrapping_add(1);
        if level_tick % 4 == 0 {
            let payload = format!(
                "{{\"mic\":{:.5},\"system\":{:.5},\"outputs\":{},\"mic_muted\":{},\"system_muted\":{}}}",
                mic_level,
                loopback_level,
                loopback_sources.len(),
                mic_muted,
                system_muted
            );
            let _ = app.emit("audio-levels", payload);
        }
    }
}
