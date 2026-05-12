import { useTranscriptStore, type SpeakerEntry } from '../store/transcriptStore'

const SPEAKER_COLORS = [
  '#3B82F6', '#10B981', '#F59E0B',
  '#EF4444', '#8B5CF6', '#EC4899'
]

const speakerMap = new Map<number, SpeakerEntry>()
let colorIndex = 0

function persistToStore() {
  useTranscriptStore.getState().initSpeakerMap(Array.from(speakerMap.values()))
}

export const speakerMapper = {
  init(knownSpeakers: Array<{ id: number; name: string; role?: string }>) {
    speakerMap.clear()
    colorIndex = 0
    knownSpeakers.forEach(s => {
      speakerMap.set(s.id, {
        id: s.id,
        name: s.name,
        role: s.role || '',
        color: SPEAKER_COLORS[colorIndex++ % SPEAKER_COLORS.length]
      })
    })
    persistToStore()
  },

  restoreFromPersisted(entries: SpeakerEntry[]) {
    speakerMap.clear()
    colorIndex = 0
    entries.forEach(entry => {
      speakerMap.set(entry.id, entry)
      const idx = SPEAKER_COLORS.indexOf(entry.color)
      if (idx >= 0) colorIndex = Math.max(colorIndex, idx + 1)
    })
  },

  updateFromParticipants(names: string[]) {
    let changed = false
    names.forEach((name, idx) => {
      if (!speakerMap.has(idx)) {
        speakerMap.set(idx, {
          id: idx,
          name,
          role: '',
          color: SPEAKER_COLORS[colorIndex++ % SPEAKER_COLORS.length]
        })
        changed = true
      }
    })
    if (changed) persistToStore()
  },

  assignName(speakerId: number, name: string, role = '') {
    const cleanName = name.trim()
    if (!cleanName) return

    const existing = speakerMap.get(speakerId)
    if (existing?.name === cleanName && existing.role === role) return

    speakerMap.set(speakerId, {
      id: speakerId,
      name: cleanName,
      role: role || existing?.role || '',
      color: existing?.color ?? SPEAKER_COLORS[colorIndex++ % SPEAKER_COLORS.length],
    })
    persistToStore()
  },

  resolve(speakerId: number): string {
    return speakerMap.get(speakerId)?.name ?? `Speaker ${speakerId}`
  },

  getSpeakerColor(speakerId: number): string {
    if (!speakerMap.has(speakerId)) {
      const entry: SpeakerEntry = {
        id: speakerId,
        name: `Speaker ${speakerId}`,
        role: '',
        color: SPEAKER_COLORS[colorIndex++ % SPEAKER_COLORS.length]
      }
      speakerMap.set(speakerId, entry)
      persistToStore()
    }
    return speakerMap.get(speakerId)!.color
  },

  getAll(): SpeakerEntry[] {
    return Array.from(speakerMap.values())
  },

  scanContextForNames(text: string, knownNames: string[], speakerId: number) {
    const patterns = knownNames.map(name =>
      new RegExp(`(i'?m|this is|hi,?\\s+it'?s)\\s+${name}`, 'i')
    )
    let changed = false
    patterns.forEach((pattern, idx) => {
      if (pattern.test(text)) {
        const existing = speakerMap.get(speakerId)
        if (existing) {
          speakerMap.set(speakerId, { ...existing, name: knownNames[idx] })
          changed = true
        }
      }
    })
    if (changed) persistToStore()
  }
}
