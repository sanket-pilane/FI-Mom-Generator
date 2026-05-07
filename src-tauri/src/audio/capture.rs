use crate::audio::processor::build_and_run_stream;
use cpal::traits::{DeviceTrait, HostTrait};
use std::sync::{Arc, Mutex};
use tauri::AppHandle;

pub struct AudioCapture {
    pub is_running: Arc<Mutex<bool>>,
}

impl AudioCapture {
    pub fn new() -> Self {
        Self {
            is_running: Arc::new(Mutex::new(false)),
        }
    }
}

pub fn start_capture(app: AppHandle, capture: Arc<Mutex<AudioCapture>>) -> anyhow::Result<()> {
    let is_running = capture.lock().unwrap().is_running.clone();
    {
        let mut running = is_running.lock().unwrap();
        if *running {
            return Ok(());
        }
        *running = true;
    }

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

        let host = cpal::default_host();

        #[cfg(target_os = "windows")]
        {
            // WASAPI loopback: use output device as input (captures system audio)
            // Step 1: get default output device
            let output_device = host
                .default_output_device()
                .expect("No output device found");

            // Step 2: get supported config for loopback
            let config = output_device
                .default_output_config()
                .expect("No output config");

            // Step 3: build INPUT stream on OUTPUT device (WASAPI loopback trick)
            // Note: this works because WASAPI allows loopback capture from output devices
            let sample_rate = config.sample_rate().0;
            let channels = config.channels();

            build_and_run_stream(
                &output_device,
                config.into(),
                app,
                is_running,
                sample_rate,
                channels,
            );
        }

        #[cfg(target_os = "macos")]
        {
            // TODO Phase 2: implement ScreenCaptureKit for system audio
            // MVP: mic only
            let input_device = host.default_input_device().expect("No input device found");
            let config = input_device
                .default_input_config()
                .expect("No input config");
            let sample_rate = config.sample_rate().0;
            let channels = config.channels();

            build_and_run_stream(
                &input_device,
                config.into(),
                app,
                is_running,
                sample_rate,
                channels,
            );
        }
    });

    Ok(())
}

pub fn stop_capture(capture: Arc<Mutex<AudioCapture>>) -> anyhow::Result<()> {
    *capture.lock().unwrap().is_running.lock().unwrap() = false;
    Ok(())
}
