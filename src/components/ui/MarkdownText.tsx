import { Fragment, useMemo } from 'react'

interface Props {
  text: string
  className?: string
}

export function MarkdownText({ text, className }: Props) {
  const nodes = useMemo(() => renderBlocks(text), [text])
  return <div className={className}>{nodes}</div>
}

function renderBlocks(text: string): React.ReactNode[] {
  const lines = text.split('\n')
  const result: React.ReactNode[] = []
  let listItems: string[] = []
  let listOrdered = false
  let key = 0

  const flushList = () => {
    if (!listItems.length) return
    const Tag = listOrdered ? 'ol' : 'ul'
    result.push(
      <Tag
        key={key++}
        className={listOrdered ? 'my-1 ml-5 list-decimal space-y-0.5' : 'my-1 ml-4 list-disc space-y-0.5'}
      >
        {listItems.map((item, i) => (
          <li key={i} className="leading-5 text-sm">
            {renderInline(item)}
          </li>
        ))}
      </Tag>,
    )
    listItems = []
  }

  for (const line of lines) {
    const trimmed = line.trim()

    // Unordered list item
    const ulMatch = trimmed.match(/^[-*+]\s+(.+)/)
    if (ulMatch) {
      if (listItems.length && listOrdered) flushList()
      listOrdered = false
      listItems.push(ulMatch[1])
      continue
    }

    // Ordered list item
    const olMatch = trimmed.match(/^\d+\.\s+(.+)/)
    if (olMatch) {
      if (listItems.length && !listOrdered) flushList()
      listOrdered = true
      listItems.push(olMatch[1])
      continue
    }

    flushList()

    // Heading
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)/)
    if (hMatch) {
      const lvl = hMatch[1].length
      const cn =
        lvl <= 2
          ? 'mt-2 mb-1 font-semibold text-sm'
          : 'mt-1.5 mb-0.5 font-medium text-sm'
      result.push(
        <p key={key++} className={cn}>
          {renderInline(hMatch[2])}
        </p>,
      )
      continue
    }

    // Blank line
    if (!trimmed) {
      // Only add spacing if there's already content (avoid leading gaps)
      if (result.length) result.push(<div key={key++} className="h-1" />)
      continue
    }

    // Regular line
    result.push(
      <p key={key++} className="text-sm leading-5">
        {renderInline(trimmed)}
      </p>,
    )
  }

  flushList()
  return result
}

// Handles **bold**, *italic*, `code` inline patterns.
// Partial/unclosed markers (streaming) fall through as plain text.
function renderInline(text: string): React.ReactNode {
  const parts: React.ReactNode[] = []
  // Match **bold**, *italic*, `code` — non-greedy, no nesting
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g
  let last = 0
  let k = 0
  let m: RegExpExecArray | null

  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(<Fragment key={k++}>{text.slice(last, m.index)}</Fragment>)

    if (m[1] !== undefined) {
      parts.push(<strong key={k++} className="font-semibold">{m[1]}</strong>)
    } else if (m[2] !== undefined) {
      parts.push(<em key={k++}>{m[2]}</em>)
    } else if (m[3] !== undefined) {
      parts.push(
        <code key={k++} className="rounded bg-black/20 px-1 py-0.5 font-mono text-[11px]">
          {m[3]}
        </code>,
      )
    }

    last = m.index + m[0].length
  }

  if (last < text.length) parts.push(<Fragment key={k++}>{text.slice(last)}</Fragment>)
  return parts.length ? parts : text
}
