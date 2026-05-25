import * as ort from 'onnxruntime-web'

// Configure ONNX Web assembly path to serve locally from public root
ort.env.wasm.wasmPaths = '/'
// Force single-thread execution to avoid browser COOP/COEP header blocks
ort.env.wasm.numThreads = 1

let session: ort.InferenceSession | null = null

export async function initSession(): Promise<ort.InferenceSession> {
  if (session) return session
  try {
    session = await ort.InferenceSession.create('/voxceleb_ECAPA512.onnx')
  } catch (err) {
    console.warn('Failed to load local ONNX model, trying CDN fallback...', err)
    // Fallback to matching version CDN for WASM binaries
    ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.26.0/dist/'
    session = await ort.InferenceSession.create('https://huggingface.co/Wespeaker/wespeaker-voxceleb-ecapa-tdnn512/resolve/main/voxceleb_ECAPA512.onnx')
  }
  return session
}

function resampleTo16k(audioBuffer: Float32Array, originalSampleRate: number): Float32Array {
  if (originalSampleRate === 16000) return audioBuffer
  const ratio = originalSampleRate / 16000
  const newLength = Math.round(audioBuffer.length / ratio)
  const result = new Float32Array(newLength)
  for (let i = 0; i < newLength; i++) {
    const srcIndex = i * ratio
    const index1 = Math.floor(srcIndex)
    const index2 = Math.min(index1 + 1, audioBuffer.length - 1)
    const weight = srcIndex - index1
    result[i] = audioBuffer[index1] * (1 - weight) + audioBuffer[index2] * weight
  }
  return result
}

function fft(real: Float32Array, imag: Float32Array) {
  const n = real.length
  let limit = 1
  let bit = n >> 1
  while (limit < n) {
    for (let i = 0; i < limit; i++) {
      if (i < bit) {
        const temp = real[i]
        real[i] = real[bit]
        real[bit] = temp
        const tempI = imag[i]
        imag[i] = imag[bit]
        imag[bit] = tempI
      }
      let k = n >> 1
      while (bit >= k) {
        bit -= k
        k >>= 1
      }
      bit += k
    }
    limit <<= 1
  }

  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len
    const wlen_r = Math.cos(angle)
    const wlen_i = Math.sin(angle)
    for (let i = 0; i < n; i += len) {
      let w_r = 1.0
      let w_i = 0.0
      const halfLen = len >> 1
      for (let j = 0; j < halfLen; j++) {
        const u = i + j
        const v = i + j + halfLen
        const t_r = real[v] * w_r - imag[v] * w_i
        const t_i = real[v] * w_i + imag[v] * w_r
        real[v] = real[u] - t_r
        imag[v] = imag[u] - t_i
        real[u] += t_r
        imag[u] += t_i
        const next_w_r = w_r * wlen_r - w_i * wlen_i
        w_i = w_r * wlen_i + w_i * wlen_r
        w_r = next_w_r
      }
    }
  }
}

function computeMelFbank(audioBuffer: Float32Array, sampleRate: number): Float32Array[] {
  const signal = resampleTo16k(audioBuffer, sampleRate)
  const frameLength = 400
  const frameStep = 160
  const fftSize = 512
  const numMelFilters = 80
  
  // Pre-emphasis
  const preemphasized = new Float32Array(signal.length)
  if (signal.length > 0) preemphasized[0] = signal[0]
  for (let i = 1; i < signal.length; i++) {
    preemphasized[i] = signal[i] - 0.97 * signal[i - 1]
  }

  // Hann window
  const window = new Float32Array(frameLength)
  for (let i = 0; i < frameLength; i++) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (frameLength - 1)))
  }

  // Mel setup
  const lowFreq = 20
  const highFreq = 8000
  const lowMel = 2595 * Math.log10(1 + lowFreq / 700)
  const highMel = 2595 * Math.log10(1 + highFreq / 700)

  const melPoints = new Float32Array(numMelFilters + 2)
  for (let i = 0; i < numMelFilters + 2; i++) {
    melPoints[i] = lowMel + (i / (numMelFilters + 1)) * (highMel - lowMel)
  }

  const hzPoints = new Float32Array(numMelFilters + 2)
  for (let i = 0; i < numMelFilters + 2; i++) {
    hzPoints[i] = 700 * (Math.pow(10, melPoints[i] / 2595) - 1)
  }

  const bins = new Int32Array(numMelFilters + 2)
  for (let i = 0; i < numMelFilters + 2; i++) {
    bins[i] = Math.floor(((fftSize + 1) * hzPoints[i]) / 16000)
  }

  const filterbank = Array.from({ length: numMelFilters }, () => new Float32Array(fftSize / 2 + 1))
  for (let m = 0; m < numMelFilters; m++) {
    const startBin = bins[m]
    const centerBin = bins[m + 1]
    const endBin = bins[m + 2]
    
    for (let k = startBin; k < centerBin; k++) {
      filterbank[m][k] = (k - startBin) / (centerBin - startBin)
    }
    for (let k = centerBin; k <= endBin; k++) {
      filterbank[m][k] = (endBin - k) / (endBin - centerBin)
    }
  }

  const numFrames = Math.max(0, Math.floor((preemphasized.length - frameLength) / frameStep) + 1)
  const framesFeatures: Float32Array[] = []

  const real = new Float32Array(fftSize)
  const imag = new Float32Array(fftSize)

  for (let f = 0; f < numFrames; f++) {
    const startOffset = f * frameStep
    real.fill(0)
    imag.fill(0)

    for (let i = 0; i < frameLength; i++) {
      real[i] = preemphasized[startOffset + i] * window[i]
    }

    fft(real, imag)

    const powerSpectrum = new Float32Array(fftSize / 2 + 1)
    for (let i = 0; i <= fftSize / 2; i++) {
      powerSpectrum[i] = real[i] * real[i] + imag[i] * imag[i]
    }

    const melEnergy = new Float32Array(numMelFilters)
    for (let m = 0; m < numMelFilters; m++) {
      let sum = 0
      for (let k = 0; k <= fftSize / 2; k++) {
        sum += powerSpectrum[k] * filterbank[m][k]
      }
      melEnergy[m] = Math.log(Math.max(sum, 1e-5))
    }
    framesFeatures.push(melEnergy)
  }

  return framesFeatures
}

export async function extractEmbedding(audioBuffer: Float32Array, sampleRate: number): Promise<Float32Array | null> {
  try {
    const sess = await initSession()
    const frames = computeMelFbank(audioBuffer, sampleRate)
    if (frames.length === 0) return null

    const timeFrames = frames.length
    const flatFeatures = new Float32Array(timeFrames * 80)
    for (let f = 0; f < timeFrames; f++) {
      flatFeatures.set(frames[f], f * 80)
    }

    const tensor = new ort.Tensor('float32', flatFeatures, [1, timeFrames, 80])
    const results = await sess.run({ feats: tensor })
    
    const outputTensor = results.embs || results.output
    if (!outputTensor) return null
    return outputTensor.data as Float32Array
  } catch (err) {
    console.error('Voice embedding extraction failed:', err)
    return null
  }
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
