function stripWrappingQuotes(value: string) {
  const trimmed = value.trim()
  const first = trimmed[0]
  const last = trimmed[trimmed.length - 1]

  if ((first === '"' || first === "'") && first === last) {
    return trimmed.slice(1, -1).trim()
  }

  return trimmed
}

export function normalizeApiKeyInput(raw: string, envVarNames: string[] = []) {
  const lines = raw
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'))

  const preferredLine = envVarNames.length
    ? lines.find(line => {
      const normalizedLine = line.replace(/^export\s+/, '')
      return envVarNames.some(name => normalizedLine.startsWith(`${name}=`))
    })
    : undefined

  const line = preferredLine ?? lines[0] ?? raw.trim()
  const assignmentMatch = line.match(/^(?:export\s+)?[A-Z][A-Z0-9_]*\s*=\s*(.*)$/i)
  let value = assignmentMatch ? assignmentMatch[1] : line

  const inlineCommentIndex = value.search(/\s+#/)
  if (inlineCommentIndex >= 0) {
    value = value.slice(0, inlineCommentIndex)
  }

  if (value.endsWith(';')) {
    value = value.slice(0, -1)
  }

  return stripWrappingQuotes(value)
}

export function isValidWebSocketSubprotocol(value: string) {
  return /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(value)
}
