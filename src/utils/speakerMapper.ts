const SPEAKER_COLORS = [
  '#3B82F6', '#10B981', '#F59E0B',
  '#EF4444', '#8B5CF6', '#EC4899'
]

interface SpeakerInfo {
  id: number
  name: string
  role: string
  color: string
}

const speakerMap = new Map<number, SpeakerInfo>()
let colorIndex = 0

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
  },

  updateFromParticipants(names: string[]) {
    names.forEach((name, idx) => {
      if (!speakerMap.has(idx)) {
        speakerMap.set(idx, {
          id: idx,
          name,
          role: '',
          color: SPEAKER_COLORS[colorIndex++ % SPEAKER_COLORS.length]
        })
      }
    })
  },

  resolve(speakerId: number): string {
    return speakerMap.get(speakerId)?.name ?? `Speaker ${speakerId}`
  },

  getSpeakerColor(speakerId: number): string {
    if (!speakerMap.has(speakerId)) {
      speakerMap.set(speakerId, {
        id: speakerId,
        name: `Speaker ${speakerId}`,
        role: '',
        color: SPEAKER_COLORS[colorIndex++ % SPEAKER_COLORS.length]
      })
    }
    return speakerMap.get(speakerId)!.color
  },

  getAll(): SpeakerInfo[] {
    return Array.from(speakerMap.values())
  },

  scanContextForNames(text: string, knownNames: string[], speakerId: number) {
    const patterns = knownNames.map(name =>
      new RegExp(`(i'?m|this is|hi,?\\s+it'?s)\\s+${name}`, 'i')
    )
    patterns.forEach((pattern, idx) => {
      if (pattern.test(text)) {
        const existing = speakerMap.get(speakerId)
        if (existing) {
          speakerMap.set(speakerId, { ...existing, name: knownNames[idx] })
        }
      }
    })
  }
}
