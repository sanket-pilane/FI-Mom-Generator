function repairJson(text) {
  const start = text.indexOf('{')
  if (start < 0) return text

  let inString = false
  let escaped = false
  const stack = []
  let validEnd = start

  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (escaped) { escaped = false; continue }
    if (ch === '\\' && inString) { escaped = true; continue }
    if (ch === '"') { inString = !inString; validEnd = i; continue }
    if (inString) continue

    if (ch === '{') { stack.push('}'); validEnd = i }
    else if (ch === '[') { stack.push(']'); validEnd = i }
    else if (ch === '}' || ch === ']') {
      if (stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop()
      } else if (stack.length > 0 && stack[stack.length - 1] !== ch) {
        stack.pop() // mismatched bracket, ignore and pop anyway
      }
      validEnd = i
      if (stack.length === 0) break
    } else if (ch !== ' ' && ch !== '\n' && ch !== '\r' && ch !== '\t' && ch !== ',') {
      validEnd = i
    }
  }

  let json = text.slice(start, validEnd + 1)

  // Remove any trailing unclosed key/values
  json = json.replace(/,\s*"[^"]*$/, '')
  json = json.replace(/,\s*$/, '')

  // Close remaining structures
  while (stack.length > 0) {
    json += stack.pop()
  }

  // Fix trailing commas before closing braces/brackets
  json = json.replace(/,\s*([}\]])/g, '$1')

  return json
}

console.log(repairJson(`{
  "docInfo": { "title": "Test" },
  "objectives": [
    "One",
    "Two"`))
