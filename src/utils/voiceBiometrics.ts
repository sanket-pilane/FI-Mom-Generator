let worker: Worker | null = null
const activeRequests = new Map<string, { resolve: (val: Float32Array | null) => void }>()

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../workers/voiceBiometrics.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => {
      const { type, embedding, taskId } = e.data
      if (type === 'result') {
        const req = activeRequests.get(taskId)
        if (req) {
          activeRequests.delete(taskId)
          req.resolve(embedding ? new Float32Array(embedding) : null)
        }
      }
    }
  }
  return worker
}

export async function extractEmbedding(audioBuffer: Float32Array, sampleRate: number): Promise<Float32Array | null> {
  return new Promise((resolve) => {
    const taskId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
          const r = Math.random() * 16 | 0
          const v = c === 'x' ? r : (r & 0x3 | 0x8)
          return v.toString(16)
        })

    activeRequests.set(taskId, { resolve })
    
    const worker = getWorker()
    // Transfer the audioData ArrayBuffer to Web Worker for zero-copy efficiency
    const audioData = audioBuffer.slice()
    worker.postMessage({
      type: 'extract',
      audioBuffer: audioData,
      sampleRate,
      taskId
    }, [audioData.buffer])
  })
}

export function cosineSimilarity(vecA: Float32Array, vecB: Float32Array): number {
  if (vecA.length !== vecB.length) return 0
  let dotProduct = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i]
    normA += vecA[i] * vecA[i]
    normB += vecB[i] * vecB[i]
  }
  if (normA === 0 || normB === 0) return 0
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB))
}
