use base64::{engine::general_purpose, Engine as _};
use cpal::traits::{DeviceTrait, StreamTrait};
use cpal::{Device, StreamConfig};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

const TARGET_SAMPLE_RATE: u32 = 48_000;
const CHUNK_MS: usize = 250;

pub fn build_and_run_stream(
    device: &Device,
    config: StreamConfig,
    app: AppHandle,
    is_running: Arc<Mutex<bool>>,
    sample_rate: u32,
    channels: u16,
) {
    let err_fn = |err| eprintln!("an error occurred on stream: {}", err);

    let chunk_size = TARGET_SAMPLE_RATE as usize * CHUNK_MS / 1000;
    let mut buffer = Vec::with_capacity(chunk_size);
    let mut previous_sample: Option<f32> = None;
    let mut resample_cursor = 0.0_f64;
    let resample_step = sample_rate as f64 / TARGET_SAMPLE_RATE as f64;
    let channel_count = channels.max(1) as usize;
    let app_clone = app.clone();
    let is_running_clone = is_running.clone();

    let stream = device
        .build_input_stream(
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
        )
        .expect("Failed to build input stream");

    stream.play().expect("Failed to play stream");

    while *is_running.lock().unwrap() {
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}
