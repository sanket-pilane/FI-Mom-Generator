import { useState, useRef, useCallback } from 'react'

const IS_TAURI = typeof window !== 'undefined' && '__TAURI__' in window

interface UseAudioCaptureOptions {
  onChunk: (buffer: ArrayBuffer) => void
}

export function useAudioCapture({ onChunk }: UseAudioCaptureOptions) {
  const [isCapturing, setIsCapturing] = useState(false)
  const unlistenRef = useRef<(() => void) | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const contextRef = useRef<AudioContext | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const startCapture = useCallback(async () => {
    if (IS_TAURI) {
      // Tauri mode: invoke Rust command, listen for audio-chunk events
      const { invoke } = await import('@tauri-apps/api/core')
      const { listen } = await import('@tauri-apps/api/event')
      
      const unlisten = await listen<string>('audio-chunk', (event) => {
        // Decode base64 → ArrayBuffer
        const binary = atob(event.payload)
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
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
      // Browser mode: getUserMedia (mic only — for development testing)
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const context = new AudioContext({ sampleRate: 48000 })
      streamRef.current = stream
      contextRef.current = context
      
      const source = context.createMediaStreamSource(stream)
      const processor = context.createScriptProcessor(4096, 1, 1)
      const silentOutput = context.createGain()
      silentOutput.gain.value = 0
      processorRef.current = processor
      
      processor.onaudioprocess = (e) => {
        const float32 = e.inputBuffer.getChannelData(0)
        const int16 = new Int16Array(float32.length)
        for (let i = 0; i < float32.length; i++) {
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
    if (IS_TAURI) {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('stop_audio_capture')
      unlistenRef.current?.()
      unlistenRef.current = null
    } else {
      processorRef.current?.disconnect()
      await contextRef.current?.close()
      streamRef.current?.getTracks().forEach(track => track.stop())
      processorRef.current = null
      contextRef.current = null
      streamRef.current = null
    }
    setIsCapturing(false)
  }, [])

  return { startCapture, stopCapture, isCapturing }
}
