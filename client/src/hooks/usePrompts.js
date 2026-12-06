/**
 * usePrompts.js
 *
 * The ONE switch for every pop-up prompt (phase tips, "you can't do that" notices, confirmations).
 * Remembered in localStorage (`arena.prompts`: 'off' = off, anything else = on), so a player who
 * turns prompts off does not have to do it again on their next visit.
 *
 * The older "Show phase tips" setting (`arena.phaseTips`) is migrated once: if it was 'off',
 * prompts start off; the old key is then removed.
 */
import { useCallback, useState } from 'react'

const KEY = 'arena.prompts'
const OLD_TIPS_KEY = 'arena.phaseTips'

function load() {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return saved !== 'off'
    const old = localStorage.getItem(OLD_TIPS_KEY)
    if (old !== null) {
      localStorage.removeItem(OLD_TIPS_KEY)
      if (old === 'off') { localStorage.setItem(KEY, 'off'); return false }
    }
  } catch { /* storage blocked: default to on */ }
  return true
}

export function usePrompts() {
  const [promptsOn, setState] = useState(load)
  const setPromptsOn = useCallback((on) => {
    setState(on)
    try { localStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* not remembered */ }
  }, [])
  return { promptsOn, setPromptsOn }
}
