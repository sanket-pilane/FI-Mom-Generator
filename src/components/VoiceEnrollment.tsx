import { useState, useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { Mic, Trash2, CheckCircle2, AlertCircle, Square } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Button } from './ui/button'
import { useAuthStore } from '../store/authStore'
import { useTranscriptStore } from '../store/transcriptStore'
import { extractEmbedding } from '../utils/voiceBiometrics'

interface EnrolledVoice {
  name: string
  embedding: number[]
  enrolledAt: number
}

export default function VoiceEnrollment() {
  const user = useAuthStore(state => state.user)
  const meetingAttendees = useTranscriptStore(state => state.meetingAttendees)
  
  const [enrolledVoices, setEnrolledVoices] = useState<EnrolledVoice[]>([])
  const [speakerName, setSpeakerName] = useState('')
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [processing, setProcessing] = useState(false)

  const audioContextRef = useRef<any>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const audioChunksRef = useRef<Float32Array[]>([])
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Load enrolled voices
  useEffect(() => {
    const saved = localStorage.getItem('mom-ai-voice-prints')
    if (saved) {
      try {
        setEnrolledVoices(JSON.parse(saved))
      } catch (err) {
        console.error('Failed to parse enrolled voices', err)
      }
    }

    // Set default name
    const defaultName = user?.user_metadata?.full_name || meetingAttendees[0]?.name || 'Host'
    setSpeakerName(defaultName)
  }, [user, meetingAttendees])

  const saveVoices = (voices: EnrolledVoice[]) => {
    localStorage.setItem('mom-ai-voice-prints', JSON.stringify(voices))
    setEnrolledVoices(voices)
  }

  const startRecording = async () => {
    if (!speakerName.trim()) {
      toast.error('Speaker name required', { description: 'Please enter a name for the voice print.' })
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
      const audioContext = new AudioCtx()
      audioContextRef.current = audioContext

      const source = audioContext.createMediaStreamSource(stream)
      // 4096 buffer size
      const processor = audioContext.createScriptProcessor(4096, 1, 1)
      processorRef.current = processor

      audioChunksRef.current = []
      setRecordingSeconds(0)
      setIsRecording(true)

      processor.onaudioprocess = (e) => {
        const inputData = e.inputBuffer.getChannelData(0)
        audioChunksRef.current.push(new Float32Array(inputData))
      }

      source.connect(processor)
      processor.connect(audioContext.destination)

      // Start 10 seconds timer
      let seconds = 0
      recordingTimerRef.current = setInterval(() => {
        seconds += 1
        setRecordingSeconds(seconds)
        if (seconds >= 10) {
          stopRecording(true)
        }
      }, 1000)

      toast.info('Recording started', { description: 'Speak naturally for 10 seconds.' })
    } catch (err) {
      console.error('Failed to access microphone', err)
      toast.error('Microphone access failed', { description: 'Please check your permissions and try again.' })
    }
  }

  const stopRecording = async (shouldSave = true) => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current)
      recordingTimerRef.current = null
    }

    setIsRecording(false)

    if (processorRef.current) {
      processorRef.current.disconnect()
      processorRef.current = null
    }

    if (audioContextRef.current) {
      audioContextRef.current.close()
      audioContextRef.current = null
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop())
      streamRef.current = null
    }

    if (!shouldSave || audioChunksRef.current.length === 0) {
      audioChunksRef.current = []
      return
    }

    setProcessing(true)
    const toastId = toast.loading('Processing voice print', { description: 'Extracting speaker embeddings using ONNX...' })

    try {
      // Concatenate all chunks
      let totalLength = 0
      for (const chunk of audioChunksRef.current) {
        totalLength += chunk.length
      }

      const flatAudio = new Float32Array(totalLength)
      let offset = 0
      for (const chunk of audioChunksRef.current) {
        flatAudio.set(chunk, offset)
        offset += chunk.length
      }

      // We assume default sample rate of AudioContext (usually 44100 or 48000)
      const sampleRate = audioContextRef.current?.sampleRate || 44100
      const embedding = await extractEmbedding(flatAudio, sampleRate)

      if (!embedding) {
        throw new Error('Could not compute embedding vector')
      }

      // Convert Float32Array to standard array for JSON serialization
      const embArray = Array.from(embedding)

      // Check if speaker name already exists and overwrite or update
      const existingIdx = enrolledVoices.findIndex(v => v.name.toLowerCase() === speakerName.toLowerCase())
      const newVoice: EnrolledVoice = {
        name: speakerName.trim(),
        embedding: embArray,
        enrolledAt: Date.now()
      }

      let updatedVoices = [...enrolledVoices]
      if (existingIdx >= 0) {
        updatedVoices[existingIdx] = newVoice
      } else {
        updatedVoices.push(newVoice)
      }

      saveVoices(updatedVoices)
      toast.success('Voice print enrolled successfully', {
        id: toastId,
        description: `Voice print for "${speakerName}" registered.`
      })
    } catch (err) {
      console.error('Error processing audio', err)
      toast.error('Voice print extraction failed', {
        id: toastId,
        description: 'Failed to extract voice embedding. Please try speaking louder.'
      })
    } finally {
      setProcessing(false)
      audioChunksRef.current = []
    }
  }

  const deleteVoice = (name: string) => {
    const updated = enrolledVoices.filter(v => v.name !== name)
    saveVoices(updated)
    toast.success('Voice print deleted', { description: `Removed voice print for "${name}".` })
  }

  return (
    <Card className="premium-glass">
      <CardHeader className="pb-4">
        <CardTitle className="text-lg tracking-tight flex items-center gap-2">
          <Mic className="h-5 w-5 text-primary" />
          Voice Biometrics & Fingerprinting
        </CardTitle>
        <CardDescription>
          Enroll your voice print locally. The application will match live audio against these signatures to identify speakers accurately.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-4 rounded-xl border border-border/40 bg-card/30 p-4">
          <div className="space-y-2">
            <Label htmlFor="speaker-name">Attendee / Speaker Name</Label>
            <Input
              id="speaker-name"
              placeholder="e.g. Pritam"
              value={speakerName}
              onChange={e => setSpeakerName(e.target.value)}
              disabled={isRecording || processing}
              className="max-w-md bg-background/50 rounded-xl"
            />
          </div>

          <div className="flex items-center gap-4">
            {!isRecording ? (
              <Button
                onClick={startRecording}
                disabled={processing || !speakerName.trim()}
                className="rounded-xl flex items-center gap-2 bg-primary hover:bg-primary/95 text-primary-foreground font-medium shadow-soft"
              >
                <Mic className="h-4 w-4" />
                Record Voice Print (10s)
              </Button>
            ) : (
              <Button
                onClick={() => stopRecording(false)}
                variant="destructive"
                className="rounded-xl flex items-center gap-2 font-medium"
              >
                <Square className="h-4 w-4" />
                Cancel Recording ({10 - recordingSeconds}s remaining)
              </Button>
            )}

            {isRecording && (
              <div className="flex items-center gap-2">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                </span>
                <span className="text-sm font-medium text-red-500 animate-pulse">Recording...</span>
              </div>
            )}
          </div>

          {isRecording && (
            <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
              <div
                className="bg-primary h-full transition-all duration-1000 ease-linear"
                style={{ width: `${(recordingSeconds / 10) * 100}%` }}
              />
            </div>
          )}
        </div>

        {enrolledVoices.length > 0 ? (
          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-foreground/80">Enrolled Voice Prints</h4>
            <div className="grid gap-2 sm:grid-cols-2">
              {enrolledVoices.map(voice => (
                <div
                  key={voice.name}
                  className="flex items-center justify-between p-3 rounded-xl border border-border/40 bg-card/20 hover:bg-card/40 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-500" />
                    <div>
                      <div className="text-sm font-medium">{voice.name}</div>
                      <div className="text-[10px] text-muted-foreground">
                        Enrolled {new Date(voice.enrolledAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => deleteVoice(voice.name)}
                    className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-muted-foreground/90 bg-muted/20 border border-border/20 p-3 rounded-xl">
            <AlertCircle className="h-4 w-4 text-muted-foreground" />
            No voice prints enrolled yet. Enroll your voice to enable local biometric resolution.
          </div>
        )}
      </CardContent>
    </Card>
  )
}
