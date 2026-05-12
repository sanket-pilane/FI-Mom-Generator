import { useState, useRef, useCallback } from 'react'

interface UseAudioCaptureOptions {
  onChunk: (buffer: ArrayBuffer) => void
}

export function useAudioCapture({ onChunk }: UseAudioCaptureOptions) {
  const [isCapturing, setIsCapturing] = useState(false)
  const unlistenRef = useRef<(() => void) | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const contextRef = useRef<AudioContext | null>(null)
  const micStreamRef = useRef<MediaStream | null>(null)
  const systemStreamRef = useRef<MediaStream | null>(null)
  const micGainRef = useRef<GainNode | null>(null)
  const systemGainRef = useRef<GainNode | null>(null)

  const startCapture = useCallback(async () => {
    const { invoke, isTauri } = await import('@tauri-apps/api/core')

    if (isTauri()) {
      const { listen } = await import('@tauri-apps/api/event')

      const unlisten = await listen<string>('audio-chunk', (event) => {
        const binary = atob(event.payload)
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
        onChunk(bytes.buffer)
      })

      unlistenRef.current = unlisten

      try {
        await invoke('start_audio_capture')
      } catch (err) {
        unlisten()
        unlistenRef.current = null
        throw err
      }
    } else {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      const systemStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        } as MediaTrackConstraints,
      })

      systemStream.getVideoTracks().forEach(track => {
        track.enabled = false
        track.stop()
      })

      if (systemStream.getAudioTracks().length === 0) {
        micStream.getTracks().forEach(track => track.stop())
        systemStream.getTracks().forEach(track => track.stop())
        throw new Error('No system audio was shared. Select the meeting Chrome tab and enable "Share tab audio".')
      }

      const context = new AudioContext({ sampleRate: 48000 })
      micStreamRef.current = micStream
      systemStreamRef.current = systemStream
      contextRef.current = context

      const destination = context.createMediaStreamDestination()
      const micSource = context.createMediaStreamSource(micStream)
      const systemSource = context.createMediaStreamSource(systemStream)
      const micGain = context.createGain()
      const systemGain = context.createGain()
      micGain.gain.value = 0.9
      systemGain.gain.value = 1.0
      micGainRef.current = micGain
      systemGainRef.current = systemGain

      micSource.connect(micGain)
      systemSource.connect(systemGain)
      micGain.connect(destination)
      systemGain.connect(destination)

      const source = context.createMediaStreamSource(destination.stream)
      const processor = context.createScriptProcessor(4096, 1, 1)
      const silentOutput = context.createGain()
      silentOutput.gain.value = 0
      processorRef.current = processor

      processor.onaudioprocess = (e) => {
        const float32 = e.inputBuffer.getChannelData(0)
        const int16 = new Int16Array(float32.length)
        for (let i = 0; i < float32.length; i += 1) {
          int16[i] = Math.max(-32768, Math.min(32767, float32[i] * 32767))
        }
        onChunk(int16.buffer)
      }

      source.connect(processor)
      processor.connect(silentOutput)
      silentOutput.connect(context.destination)
    }

    setIsCapturing(true)
  }, [onChunk])

  const stopCapture = useCallback(async () => {
    const { invoke, isTauri } = await import('@tauri-apps/api/core')

    if (isTauri()) {
      await invoke('stop_audio_capture')
      unlistenRef.current?.()
      unlistenRef.current = null
    } else {
      processorRef.current?.disconnect()
      await contextRef.current?.close()
      micStreamRef.current?.getTracks().forEach(track => track.stop())
      systemStreamRef.current?.getTracks().forEach(track => track.stop())
      processorRef.current = null
      contextRef.current = null
      micStreamRef.current = null
      systemStreamRef.current = null
      micGainRef.current = null
      systemGainRef.current = null
    }
    setIsCapturing(false)
  }, [])

  const toggleMicMute = useCallback(async (muted: boolean) => {
    const { invoke, isTauri } = await import('@tauri-apps/api/core')

    if (isTauri()) {
      await invoke('set_mic_muted', { muted })
      return
    }

    if (micGainRef.current) {
      micGainRef.current.gain.value = muted ? 0 : 0.9
    }
  }, [])

  const toggleSystemMute = useCallback(async (muted: boolean) => {
    const { invoke, isTauri } = await import('@tauri-apps/api/core')

    if (isTauri()) {
      await invoke('set_system_muted', { muted })
      return
    }

    if (systemGainRef.current) {
      systemGainRef.current.gain.value = muted ? 0 : 1.0
    }
  }, [])

  return { startCapture, stopCapture, toggleMicMute, toggleSystemMute, isCapturing }
}
