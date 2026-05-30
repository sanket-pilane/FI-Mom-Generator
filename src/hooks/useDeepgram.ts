import { useCallback, useRef, useState } from 'react'
import { isValidWebSocketSubprotocol, normalizeApiKeyInput } from '../utils/apiKeys'

export interface DeepgramOptions {
  apiKey: string
  keyterms?: string[]
  language?: string
  confidenceThreshold?: number
  channels?: number
}

export interface TranscriptEvent {
  type: 'FINAL' | 'INTERIM'
  text: string
  speakerId: number
  channelIndex?: number
  confidence: number
  avgWordConfidence: number
  lowConfidence: boolean
  start: number
  duration: number
  detectedLanguage?: string
  words: Array<{ word: string; confidence: number; start: number; end: number; speaker: number }>
}

export function useDeepgram() {
  const wsRef = useRef<WebSocket | null>(null)
  const keepAliveRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const manualDisconnectRef = useRef(false)
  const connectRef = useRef<((options: DeepgramOptions) => Promise<void>) | null>(null)
  const [isConnected, setIsConnected] = useState(false)
  const callbackRef = useRef<((event: TranscriptEvent) => void) | null>(null)
  const optionsRef = useRef<DeepgramOptions | null>(null)
  
  const reconnectAttemptsRef = useRef(0)
  const chunkQueueRef = useRef<ArrayBuffer[]>([])

  const connect = useCallback(async (options: DeepgramOptions) => {
    manualDisconnectRef.current = false
    reconnectAttemptsRef.current = 0

    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current)
      reconnectTimeoutRef.current = null
    }

    if (keepAliveRef.current) {
      clearInterval(keepAliveRef.current)
      keepAliveRef.current = null
    }

    if (wsRef.current) {
      wsRef.current.onclose = null
      wsRef.current.close()
      wsRef.current = null
    }

    const apiKey = normalizeApiKeyInput(options.apiKey, ['VITE_DEEPGRAM_API_KEY', 'DEEPGRAM_API_KEY'])
    optionsRef.current = { ...options, apiKey }

    if (!apiKey) {
      throw new Error('Deepgram API key is missing. Go to Settings and enter your key.')
    }

    if (!isValidWebSocketSubprotocol(apiKey)) {
      throw new Error('Deepgram API key is invalid. Paste only the key value, not the full VITE_DEEPGRAM_API_KEY=... line.')
    }

    const resolvedLanguage = options.language === 'multi' ? 'hi' : (options.language || 'en-IN')
    const params = new URLSearchParams({
      model: 'nova-3',
      language: resolvedLanguage,
      encoding: 'linear16',
      sample_rate: '48000',
      channels: String(options.channels || 1),
      smart_format: 'true',
      punctuate: 'true',
      diarize: 'true',
      numerals: 'true',
      interim_results: 'true',
      endpointing: '300',
      utterance_end_ms: '1000',
      vad_events: 'true',
    })

    if (options.keyterms?.length) {
      const uniqueKeyterms = new Set(options.keyterms.map(k => k.trim()).filter(Boolean))
      uniqueKeyterms.forEach(k => params.append('keyterm', k))
    }

    const url = `wss://api.deepgram.com/v1/listen?${params.toString()}`

    const ws = new WebSocket(url, ['token', apiKey])
    wsRef.current = ws

    ws.onopen = () => {
      setIsConnected(true)
      reconnectAttemptsRef.current = 0

      // Send an immediate KeepAlive to satisfy the initial connection window
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'KeepAlive' }))
      }

      // Clear stale buffered chunks to prevent network choke and timestamp collision on Deepgram server
      if (chunkQueueRef.current.length > 0) {
        console.log(`[FI-MOM Deepgram] Reconnected. Cleared ${chunkQueueRef.current.length} stale buffered chunks to prevent server collision.`)
        chunkQueueRef.current = []
      }

      // Maintain a strict 3-second KeepAlive interval to prevent any idle timeouts
      keepAliveRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'KeepAlive' }))
        }
      }, 3_000)
    }

    ws.onclose = (event) => {
      setIsConnected(false)
      if (keepAliveRef.current) {
        clearInterval(keepAliveRef.current)
        keepAliveRef.current = null
      }

      if (wsRef.current === ws) {
        wsRef.current = null
      }

      if (!manualDisconnectRef.current && optionsRef.current) {
        const attempts = reconnectAttemptsRef.current
        if (attempts >= 5) {
          console.error(`[FI-MOM Deepgram] Reconnect failed after ${attempts} attempts. Stopped reconnecting.`)
          return
        }

        const delay = 1500 * Math.pow(2, attempts)
        reconnectAttemptsRef.current = attempts + 1
        console.warn(`Deepgram WS closed unexpectedly (${event.code}: ${event.reason || 'no reason'}). Reconnecting in ${delay}ms (attempt ${attempts + 1}/5)...`)
        
        reconnectTimeoutRef.current = setTimeout(() => {
          if (optionsRef.current && !manualDisconnectRef.current) {
            connectRef.current?.(optionsRef.current)
          }
        }, delay)
      }
    }
    ws.onerror = (e) => console.error('Deepgram WS error:', e)

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        const alt = data?.channel?.alternatives?.[0]
        if (!alt || !alt.transcript) return

        const words = alt.words || []
        const avgWordConfidence = words.length
          ? words.reduce((sum: number, w: any) => sum + (w.confidence || 0), 0) / words.length
          : alt.confidence || 0

        const speakerId = words[0]?.speaker ?? 0
        const threshold = options.confidenceThreshold ?? 0.75
        const channelIndex = data.channel_index ?? 0

        const transcriptEvent: TranscriptEvent = {
          type: data.is_final ? 'FINAL' : 'INTERIM',
          text: alt.transcript,
          speakerId,
          channelIndex,
          confidence: alt.confidence ?? 0,
          avgWordConfidence,
          lowConfidence: avgWordConfidence < threshold,
          start: data.start || 0,
          duration: data.duration || 0,
          words: words.map((w: any) => ({
            word: w.punctuated_word || w.word,
            confidence: w.confidence,
            start: w.start,
            end: w.end,
            speaker: w.speaker ?? 0,
          }))
        }

        callbackRef.current?.(transcriptEvent)
      } catch (err) {
        console.error('Deepgram message parse error:', err)
      }
    }

    // Wait for connection open
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Deepgram connection timeout')), 10000)
      ws.addEventListener('open', () => { clearTimeout(timeout); resolve() }, { once: true })
      ws.addEventListener('error', () => { clearTimeout(timeout); reject(new Error('Deepgram connection failed')) }, { once: true })
      ws.addEventListener('close', () => { clearTimeout(timeout); reject(new Error('Deepgram connection closed before it opened')) }, { once: true })
    })
  }, [])

  connectRef.current = connect

  const sendChunk = useCallback((buffer: ArrayBuffer) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(buffer)
    } else if (!manualDisconnectRef.current) {
      chunkQueueRef.current.push(buffer)
      if (chunkQueueRef.current.length > 80) {
        chunkQueueRef.current.shift()
      }
    }
  }, [])

  const disconnect = useCallback(() => {
    manualDisconnectRef.current = true
    chunkQueueRef.current = []

    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current)
      reconnectTimeoutRef.current = null
    }

    if (keepAliveRef.current) {
      clearInterval(keepAliveRef.current)
      keepAliveRef.current = null
    }

    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'CloseStream' }))
      }
      wsRef.current.close()
      wsRef.current = null
    }
    setIsConnected(false)
  }, [])

  const onTranscript = useCallback((cb: (event: TranscriptEvent) => void) => {
    callbackRef.current = cb
  }, [])

  return { connect, disconnect, sendChunk, onTranscript, isConnected }
}
