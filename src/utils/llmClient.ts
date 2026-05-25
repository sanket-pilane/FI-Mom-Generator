import { useSettingsStore } from '../store/settingsStore'

const FALLBACK_GEMINI_MODEL = 'gemini-2.0-flash'
const FALLBACK_GROQ_MODEL = 'llama-3.3-70b-versatile'
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'
const GROQ_BASE = 'https://api.groq.com/openai/v1/chat/completions'

export interface LLMCallOptions {
  temperature: number
  maxOutputTokens: number
  jsonMode?: boolean
  jsonSchema?: object
  systemInstruction?: string
  modelOverride?: string
  providerOverride?: 'gemini' | 'groq'
}

export function isLLMConfigured(): boolean {
  const { llmProvider, geminiApiKey, groqApiKey } = useSettingsStore.getState()
  return llmProvider === 'groq' ? !!groqApiKey.trim() : !!geminiApiKey.trim()
}

export async function callLLM(prompt: string, options: LLMCallOptions): Promise<string> {
  const { llmProvider, geminiApiKey, geminiModel, groqApiKey, groqModel } = useSettingsStore.getState()
  const provider = options.providerOverride || llmProvider
  if (provider === 'groq') {
    return callGroq(groqApiKey, options.modelOverride || groqModel || FALLBACK_GROQ_MODEL, prompt, options)
  }
  return callGemini(geminiApiKey, options.modelOverride || geminiModel || FALLBACK_GEMINI_MODEL, prompt, options)
}

export async function streamLLM(
  prompt: string,
  options: LLMCallOptions,
  onDelta: (delta: string) => void,
): Promise<string> {
  const { llmProvider, geminiApiKey, geminiModel, groqApiKey, groqModel } = useSettingsStore.getState()
  const provider = options.providerOverride || llmProvider
  if (provider === 'groq') {
    return streamGroq(groqApiKey, options.modelOverride || groqModel || FALLBACK_GROQ_MODEL, prompt, options, onDelta)
  }
  return streamGemini(geminiApiKey, options.modelOverride || geminiModel || FALLBACK_GEMINI_MODEL, prompt, options, onDelta)
}

// --- Gemini ---

async function callGemini(
  apiKey: string,
  model: string,
  prompt: string,
  options: LLMCallOptions,
): Promise<string> {
  if (!apiKey.trim()) throw new Error('Gemini API key is missing. Add it in Settings → AI.')

  const genConfig: Record<string, unknown> = {
    temperature: options.temperature,
    maxOutputTokens: options.maxOutputTokens,
  }
  if (options.jsonMode) {
    genConfig.responseMimeType = 'application/json'
    if (options.jsonSchema) genConfig.responseSchema = options.jsonSchema
  }

  const body: Record<string, unknown> = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: genConfig,
  }
  if (options.systemInstruction) {
    body.system_instruction = { parts: [{ text: options.systemInstruction }] }
  }

  const response = await fetch(`${GEMINI_BASE}/${model}:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  if (response.status === 429) throw new Error('Gemini rate limit reached. Wait a moment or switch to a different model in Settings → AI.')
  if (!response.ok) throw new Error(`Gemini request failed: ${response.status} (model: ${model})`)

  const data = await response.json()
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
}

async function streamGemini(
  apiKey: string,
  model: string,
  prompt: string,
  options: LLMCallOptions,
  onDelta: (delta: string) => void,
): Promise<string> {
  if (!apiKey.trim()) throw new Error('Gemini API key is missing. Add it in Settings → AI.')

  const genConfig: Record<string, unknown> = {
    temperature: options.temperature,
    maxOutputTokens: options.maxOutputTokens,
  }
  if (options.jsonMode) {
    genConfig.responseMimeType = 'application/json'
    if (options.jsonSchema) genConfig.responseSchema = options.jsonSchema
  }

  const streamBody: Record<string, unknown> = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: genConfig,
  }
  if (options.systemInstruction) {
    streamBody.system_instruction = { parts: [{ text: options.systemInstruction }] }
  }

  const response = await fetch(`${GEMINI_BASE}/${model}:streamGenerateContent?key=${apiKey}&alt=sse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(streamBody),
  })

  if (response.status === 429) throw new Error('Gemini rate limit reached. Wait a moment or switch to a different model in Settings → AI.')
  if (!response.ok) throw new Error(`Gemini request failed: ${response.status} (model: ${model})`)

  // Fallback for older WebView2 that doesn't expose response.body as ReadableStream.
  if (!response.body) {
    const text = await callGemini(apiKey, model, prompt, options)
    onDelta(text)
    return text
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let sseBuffer = ''
  let fullText = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      sseBuffer += decoder.decode(value, { stream: true })
      const lines = sseBuffer.split('\n')
      sseBuffer = lines.pop() ?? ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const payload = line.slice(6).trim()
        if (!payload) continue
        try {
          const event = JSON.parse(payload)
          const chunk: string = event?.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
          if (chunk) {
            fullText += chunk
            onDelta(chunk)
          }
        } catch { /* malformed SSE chunk */ }
      }
    }
  } finally {
    reader.releaseLock()
  }

  return fullText
}

// --- Groq ---

async function callGroq(
  apiKey: string,
  model: string,
  prompt: string,
  options: LLMCallOptions,
): Promise<string> {
  if (!apiKey.trim()) throw new Error('Groq API key is missing. Add it in Settings → AI.')

  // Groq requires the word "JSON" in the prompt when using json_object response format.
  const content = options.jsonMode
    ? `${prompt}\n\nReturn your response as a valid JSON object.`
    : prompt

  const messages: Array<{ role: string; content: string }> = []
  if (options.systemInstruction) messages.push({ role: 'system', content: options.systemInstruction })
  messages.push({ role: 'user', content })

  const groqBody: Record<string, unknown> = {
    model,
    messages,
    temperature: options.temperature,
    max_tokens: options.maxOutputTokens,
  }
  if (options.jsonMode) groqBody.response_format = { type: 'json_object' }

  const response = await fetch(GROQ_BASE, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify(groqBody),
  })

  if (response.status === 429) throw new Error('Groq rate limit reached. Wait a moment or switch to a different model in Settings → AI.')
  if (!response.ok) throw new Error(`Groq request failed: ${response.status} (model: ${model})`)

  const data = await response.json()
  return data?.choices?.[0]?.message?.content || ''
}

async function streamGroq(
  apiKey: string,
  model: string,
  prompt: string,
  options: LLMCallOptions,
  onDelta: (delta: string) => void,
): Promise<string> {
  if (!apiKey.trim()) throw new Error('Groq API key is missing. Add it in Settings → AI.')

  const content = options.jsonMode
    ? `${prompt}\n\nReturn your response as a valid JSON object.`
    : prompt

  const streamMessages: Array<{ role: string; content: string }> = []
  if (options.systemInstruction) streamMessages.push({ role: 'system', content: options.systemInstruction })
  streamMessages.push({ role: 'user', content })

  const groqStreamBody: Record<string, unknown> = {
    model,
    messages: streamMessages,
    temperature: options.temperature,
    max_tokens: options.maxOutputTokens,
    stream: true,
  }
  if (options.jsonMode) groqStreamBody.response_format = { type: 'json_object' }

  const response = await fetch(GROQ_BASE, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify(groqStreamBody),
  })

  if (response.status === 429) throw new Error('Groq rate limit reached. Wait a moment or switch to a different model in Settings → AI.')
  if (!response.ok) throw new Error(`Groq request failed: ${response.status} (model: ${model})`)

  if (!response.body) {
    const text = await callGroq(apiKey, model, prompt, { ...options, maxOutputTokens: options.maxOutputTokens })
    onDelta(text)
    return text
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let sseBuffer = ''
  let fullText = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      sseBuffer += decoder.decode(value, { stream: true })
      const lines = sseBuffer.split('\n')
      sseBuffer = lines.pop() ?? ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const payload = line.slice(6).trim()
        if (!payload || payload === '[DONE]') continue
        try {
          const event = JSON.parse(payload)
          const chunk: string = event?.choices?.[0]?.delta?.content ?? ''
          if (chunk) {
            fullText += chunk
            onDelta(chunk)
          }
        } catch { /* malformed SSE chunk */ }
      }
    }
  } finally {
    reader.releaseLock()
  }

  return fullText
}
