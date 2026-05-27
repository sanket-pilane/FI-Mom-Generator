import { useEffect, useRef } from 'react'

interface ShortcutConfig {
  onToggleRecord?: () => void
  onToggleMic?: () => void
  onToggleSystem?: () => void
  onToggleSidebar?: () => void
  onOpenSetup?: () => void
  onNavigateSettings?: () => void
}

export function useKeyboardShortcuts(config: ShortcutConfig) {
  const configRef = useRef(config)
  configRef.current = config

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing inside input, textarea, or contenteditable
      const activeEl = document.activeElement
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.getAttribute('contenteditable') === 'true')
      ) {
        return
      }

      const cfg = configRef.current

      // Alt + R: Toggle recording / start setup
      if (e.altKey && e.key.toLowerCase() === 'r') {
        e.preventDefault()
        cfg.onToggleRecord?.()
      }

      // Alt + M: Toggle mic mute
      if (e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        cfg.onToggleMic?.()
      }

      // Alt + S: Toggle system mute
      if (e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        cfg.onToggleSystem?.()
      }

      // Alt + B: Toggle sidebar
      if (e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        cfg.onToggleSidebar?.()
      }

      // Alt + N: Open setup modal (New capture)
      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        cfg.onOpenSetup?.()
      }

      // Alt + ,: Go to Settings page
      if (e.altKey && e.key === ',') {
        e.preventDefault()
        cfg.onNavigateSettings?.()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
