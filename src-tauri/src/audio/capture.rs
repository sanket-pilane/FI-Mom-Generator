#[cfg(not(target_os = "windows"))]
use crate::audio::processor::build_and_run_stream;
#[cfg(target_os = "windows")]
use crate::audio::processor::{build_collector_stream, run_mixer_emitter};
use cpal::traits::{DeviceTrait, HostTrait};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{AppHandle, Emitter};

pub struct AudioCapture {
    pub is_running: Arc<Mutex<bool>>,
    pub mic_muted: Arc<AtomicBool>,
    pub system_muted: Arc<AtomicBool>,
}

impl AudioCapture {
    pub fn new() -> Self {
        Self {
            is_running: Arc::new(Mutex::new(false)),
            mic_muted: Arc::new(AtomicBool::new(false)),
            system_muted: Arc::new(AtomicBool::new(false)),
        }
    }
}

pub fn start_capture(app: AppHandle, capture: Arc<Mutex<AudioCapture>>) -> anyhow::Result<()> {
    let host = cpal::default_host();
    let has_input = host.default_input_device().is_some();
    let output_count = host
        .output_devices()
        .map(|devices| devices.count())
        .unwrap_or(0);

    log::info!(
        "Audio capture requested. default_input_present={}, output_device_count={}",
        has_input,
        output_count
    );

    if !has_input && output_count == 0 {
        log::error!("No microphone or output audio devices are available to CPAL.");
        let hint = if cfg!(target_os = "windows") {
            "Check Windows sound devices and microphone privacy settings."
        } else if cfg!(target_os = "macos") {
            "Check System Preferences > Security & Privacy > Microphone."
        } else {
            "Check your system audio settings."
        };
        return Err(anyhow::anyhow!(
            "No microphone or audio devices available. {hint}"
        ));
    }

    let (is_running, mic_muted, system_muted) = {
        let capture = capture.lock().unwrap();
        (
            capture.is_running.clone(),
            capture.mic_muted.clone(),
            capture.system_muted.clone(),
        )
    };
    {
        let mut running = is_running.lock().unwrap();
        if *running {
            log::info!("Audio capture start ignored because capture is already running.");
            return Ok(());
        }
        *running = true;
    }
    mic_muted.store(false, Ordering::Relaxed);
    system_muted.store(false, Ordering::Relaxed);

    // Clone app handle so inner threads can emit error events
    #[cfg(target_os = "windows")]
    let app_for_mic = app.clone();

    // MUST spawn dedicated thread for CPAL on Windows
    std::thread::spawn(move || {
        // Initialize COM on this thread (required for WASAPI on Windows)
        #[cfg(target_os = "windows")]
        unsafe {
            windows::Win32::System::Com::CoInitializeEx(
                None,
                windows::Win32::System::Com::COINIT_MULTITHREADED,
            )
            .ok();
        }

        #[cfg(target_os = "windows")]
        {
            use std::collections::VecDeque;

            let mic_buf: Arc<Mutex<VecDeque<f32>>> = Arc::new(Mutex::new(VecDeque::new()));
            type SharedAudioBuffer = Arc<Mutex<VecDeque<f32>>>;
            let loopback_bufs: Arc<Mutex<Vec<SharedAudioBuffer>>> =
                Arc::new(Mutex::new(Vec::new()));

            // --- Thread 1: microphone (local speaker's voice) ---
            let mic_buf_c = mic_buf.clone();
            let mic_running = is_running.clone();
            std::thread::spawn(move || {
                unsafe {
                    windows::Win32::System::Com::CoInitializeEx(
                        None,
                        windows::Win32::System::Com::COINIT_MULTITHREADED,
                    )
                    .ok();
                }
                let h = cpal::default_host();
                match h.default_input_device() {
                    Some(dev) => match dev.default_input_config() {
                        Ok(cfg) => {
                            if let Ok(name) = dev.name() {
                                log::info!(
                                    "Mic capture device: {name} ({:?})",
                                    cfg.sample_format()
                                );
                            }
                            build_collector_stream(&dev, cfg, mic_running, mic_buf_c);
                        }
                        Err(e) => {
                            log::error!(
                                "Mic capture failed: could not get default input config: {e}"
                            );
                            app_for_mic.emit(
                                    "audio-capture-error",
                                    format!("Microphone config error: {e}. Try unplugging and reconnecting your microphone, then restart the app."),
                                ).ok();
                        }
                    },
                    None => {
                        log::error!("Mic capture failed: no input device found");
                        app_for_mic.emit(
                            "audio-capture-error",
                            "No microphone detected. Please connect a microphone and enable microphone access: Settings → Privacy & security → Microphone → Let desktop apps access your microphone.",
                        ).ok();
                    }
                }
            });

            // --- Thread 2: WASAPI loopback for every output endpoint ---
            let loopback_bufs_c = loopback_bufs.clone();
            let lb_running = is_running.clone();
            std::thread::spawn(move || {
                unsafe {
                    windows::Win32::System::Com::CoInitializeEx(
                        None,
                        windows::Win32::System::Com::COINIT_MULTITHREADED,
                    )
                    .ok();
                }
                let h = cpal::default_host();

                match h.output_devices() {
                    Ok(devices) => {
                        let mut started = 0usize;
                        for dev in devices {
                            let cfg = match dev.default_output_config() {
                                Ok(cfg) => cfg,
                                Err(err) => {
                                    log::error!("Loopback output config failed: {err}");
                                    continue;
                                }
                            };
                            let name = dev.name().unwrap_or_else(|_| "Unknown output".to_string());
                            let buf: Arc<Mutex<VecDeque<f32>>> =
                                Arc::new(Mutex::new(VecDeque::new()));
                            loopback_bufs_c.lock().unwrap().push(buf.clone());
                            let running = lb_running.clone();
                            started += 1;
                            std::thread::spawn(move || {
                                unsafe {
                                    windows::Win32::System::Com::CoInitializeEx(
                                        None,
                                        windows::Win32::System::Com::COINIT_MULTITHREADED,
                                    )
                                    .ok();
                                }
                                log::info!(
                                    "Loopback capture device: {name} ({:?})",
                                    cfg.sample_format()
                                );
                                build_collector_stream(&dev, cfg, running, buf);
                            });
                        }
                        if started == 0 {
                            log::error!(
                                "Loopback capture failed: no output devices could be started"
                            );
                        } else {
                            log::info!("Loopback capture started for {started} output device(s)");
                        }
                    }
                    Err(err) => {
                        log::error!(
                            "Loopback capture failed: could not enumerate output devices: {err}"
                        );
                    }
                }
            });

            // Give both streams ~150 ms to initialise before emitting begins
            std::thread::sleep(std::time::Duration::from_millis(150));

            // --- Thread 3 (this thread): timer-based mixer + emitter ---
            run_mixer_emitter(
                app,
                is_running,
                mic_buf,
                loopback_bufs,
                mic_muted,
                system_muted,
            );
        }

        #[cfg(target_os = "macos")]
        {
            // TODO Phase 2: implement ScreenCaptureKit for system audio (mic only for now)
            let input_device = match host.default_input_device() {
                Some(dev) => dev,
                None => {
                    log::error!("macOS mic capture: no input device found");
                    app.emit(
                        "audio-capture-error",
                        "No microphone detected. Check System Preferences > Security & Privacy > Microphone.",
                    ).ok();
                    return;
                }
            };
            let config = match input_device.default_input_config() {
                Ok(cfg) => cfg,
                Err(e) => {
                    log::error!("macOS mic capture: config error: {e}");
                    app.emit(
                        "audio-capture-error",
                        format!("Microphone configuration error: {e}. Please restart the app."),
                    ).ok();
                    return;
                }
            };
            let sample_rate = config.sample_rate().0;
            let channels = config.channels();
            build_and_run_stream(&input_device, config.into(), app, is_running, sample_rate, channels);
        }

        #[cfg(not(any(target_os = "windows", target_os = "macos")))]
        {
            let _ = (app, is_running, mic_muted, system_muted);
            log::warn!("Audio capture not supported on this platform.");
        }
    });

    Ok(())
}

pub fn stop_capture(capture: Arc<Mutex<AudioCapture>>) -> anyhow::Result<()> {
    log::info!("Audio capture stop requested.");
    let capture = capture.lock().unwrap();
    *capture.is_running.lock().unwrap() = false;
    capture.mic_muted.store(false, Ordering::Relaxed);
    capture.system_muted.store(false, Ordering::Relaxed);
    Ok(())
}
