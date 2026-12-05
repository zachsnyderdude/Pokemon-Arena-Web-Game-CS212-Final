/**
 * useGame.js
 *
 * Connects React to the game engine (../../src, via ../engine.js).
 *
 * The engine owns ALL game state and rules. This hook only:
 *   • creates a game and hands it to the UI,
 *   • turns UI events into engine actions:  dispatch({ actionType, moveId, target })
 *   • re-renders after every change (the engine object is mutated, so a version counter is bumped),
 *   • runs the opponent: whenever the engine says it is player 2's decision, it asks
 *     getOpponentAction(game) (a mock with ~1.5 s of simulated latency), dispatches the action it
 *     returns exactly like a normal player move, and repeats until control returns to you.
 *
 * The opponent's brain is either the LLM (through the /api/opponent proxy; see src/services/llmOpponent.js)
 * or the offline random bot. If the LLM fails for any reason the engine falls back to the offline bot for
 * that move, so the game never gets stuck. `llmEnabled` / `setLlmEnabled` switch between them.
 * After 3 failures in a row the toggle flips to Offline Bot for this session (`llmTripped`); clicking
 * "LLM Opponent" tries the LLM again. Reloading or starting a new game also clears it.
 *
 * While the opponent decides, `isOpponentThinking` is true and the UI locks your controls.
 *
 * Pop-ups (`popup` / `closePopup`): a refused move (showNotice) also opens a pop-up in the middle of
 * the screen, and each of YOUR phases opens a "what can I do now?" tip (data/phaseTips.js), unless the
 * player switched tips off (`phaseTips` / `setPhaseTips`, remembered).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Game, getOpponentAction, getOpponentDecision, resetLlmBreaker, isLlmBreakerOpen } from '../engine'
import { phaseTip } from '../data/phaseTips'

const YOU = 0
const OPPONENT = 1
const LLM_KEY = 'arena.llmOpponent'
const TIPS_KEY = 'arena.phaseTips'

function loadTipsSetting() {
  try { return localStorage.getItem(TIPS_KEY) !== 'off' } catch { return true }   // on unless turned off
}

function loadLlmSetting() {
  try { return localStorage.getItem(LLM_KEY) !== 'off' } catch { return true }   // on unless the player turned it off
}

export function useGame(cardData) {
  // The engine object is mutated in place by the engine; `version` is bumped to re-render after each change.
  const [game, setGame] = useState(null)
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState(null)
  const [llmPref, setLlmPref] = useState(loadLlmSetting)            // what the player chose (remembered)
  const [llmStatus, setLlmStatus] = useState({ state: 'checking' })  // can the LLM be used at all? (is an API key configured?)
  const [llmTripped, setLlmTripped] = useState(false)               // switched off after 3 failures in a row (this session only)
  const [errorPopup, setErrorPopup] = useState(null)                 // { kind: 'error', title, lines }
  const [phaseTips, setPhaseTipsState] = useState(loadTipsSetting)   // show a tip when each of your phases starts
  const [dismissedTip, setDismissedTip] = useState(null)             // the phase whose tip was already closed
  const noticeTimer = useRef(null)

  const bump = useCallback(() => setVersion(v => v + 1), [])

  /**
   * Explain why something was refused: in the side panel for 4 s and, unless `popup: false`, also in a
   * pop-up in the middle of the screen that stays until it is closed.
   */
  const showNotice = useCallback((message, { popup: asPopup = true } = {}) => {
    setNotice(message)
    clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(null), 4000)
    if (asPopup) setErrorPopup({ kind: 'error', title: 'You can’t do that', lines: [message] })
  }, [])

  // When one of YOUR phases starts (or setup), its tip shows until closed — once per phase per turn.
  // Worked out from the engine on every render, so it follows the game without extra effects.
  const tipKey = game && (game.phase === 'SETUP' || game.decisionMaker() === YOU)
    ? `${game.state.turnNumber}-${game.phase}` : null
  const tip = phaseTips && tipKey && tipKey !== dismissedTip ? phaseTip(game.phase) : null
  const popup = errorPopup ?? (tip ? { kind: 'phase', ...tip } : null)

  /** ✕ / click outside / Escape: close the refused-move pop-up first, then the phase tip. */
  const closePopup = useCallback(() => {
    if (errorPopup) setErrorPopup(null)
    else if (tipKey) setDismissedTip(tipKey)
  }, [errorPopup, tipKey])

  const setPhaseTips = useCallback((on) => {
    setPhaseTipsState(on)
    try { localStorage.setItem(TIPS_KEY, on ? 'on' : 'off') } catch { /* not remembered */ }
  }, [])

  // Ask the server once whether an API key is configured. If not (or if there is no /api/opponent at all),
  // the game simply starts in Offline Bot mode: no failing requests, no warnings.
  useEffect(() => {
    let stale = false
    ;(async () => {
      try {
        const res = await fetch('/api/opponent', { headers: { Accept: 'application/json' } })
        const status = await res.json()
        if (!stale) setLlmStatus(res.ok && status && status.configured === true ? { state: 'ready' } : { state: 'unavailable', reason: 'no API key configured' })
      } catch {
        if (!stale) setLlmStatus({ state: 'unavailable', reason: 'LLM service not reachable' })
      }
    })()
    return () => { stale = true }
  }, [])

  // The LLM is used only when it is available, the player has it switched on, and it has not just failed 3 times
  const llmEnabled = llmStatus.state === 'ready' && llmPref && !llmTripped
  const llmNote = llmStatus.state === 'unavailable' ? `LLM unavailable – ${llmStatus.reason}`
    : llmStatus.state === 'checking' ? 'Checking LLM…'
    : llmTripped && llmPref ? 'LLM switched off after 3 failed attempts – click LLM Opponent to retry' : null

  /** Switch the opponent between the LLM and the offline bot (remembered for next time). */
  const setLlmEnabled = useCallback((on) => {
    if (llmStatus.state !== 'ready') return          // nothing to switch while the LLM is unavailable
    setLlmTripped(false)                             // a click on either option clears the automatic switch-off
    setLlmPref(on)
    try { localStorage.setItem(LLM_KEY, on ? 'on' : 'off') } catch { /* private window: just not remembered */ }
    if (on && game) resetLlmBreaker(game)
  }, [game, llmStatus])

  /** Start a new game. The opponent does its free setup placements immediately (it is not a turn). */
  const startGame = useCallback(async (playerPokemon, opponentPokemon) => {
    const game = Game.create({ cardData, pokemon: [playerPokemon, opponentPokemon] })
    for (let guard = 0; guard < 10 && game.getValidActions(OPPONENT).some(a => a.actionType !== 'SETUP_DONE'); guard++) {
      game.dispatch(await getOpponentAction(game, { actor: OPPONENT, delayMs: 0 }), OPPONENT)
    }
    game.dispatch({ actionType: 'SETUP_DONE' }, OPPONENT)
    setGame(game)
    setNotice(null)
    setErrorPopup(null)
    setDismissedTip(null)
    setLlmTripped(false)
    bump()
  }, [cardData, bump])

  const endGame = useCallback(() => {
    setErrorPopup(null)
    setGame(null)
    bump()
  }, [bump])

  /** Send one of YOUR actions to the engine. Returns true if the engine accepted it. */
  const dispatch = useCallback((action) => {
    if (!game) return false
    if (game.decisionMaker() === OPPONENT) {
      showNotice('Wait for your opponent to finish their turn.')
      return false
    }
    try {
      game.dispatch(action, YOU)
      bump()
      return true
    } catch (err) {
      showNotice(err.message)
      return false
    }
  }, [game, bump, showNotice])

  /** Take back your last small action (placing, selling, discarding, levelling up ...). */
  const undo = useCallback(() => {
    if (game && game.decisionMaker() !== OPPONENT && game.undo()) bump()
  }, [game, bump])

  /** Run any engine call that changes the game (e.g. the developer HP buttons) and re-render. */
  const mutate = useCallback((fn) => {
    if (!game) return
    fn(game)
    bump()
  }, [game, bump])

  // ── The asynchronous opponent loop ──────────────────────────────────
  useEffect(() => {
    if (!game || game.decisionMaker() !== OPPONENT) return undefined

    let cancelled = false
    ;(async () => {
      let action
      try {
        // LLM: no artificial delay (the request itself takes time). Offline bot: ~1.5 s simulated thinking.
        const decision = await getOpponentDecision(game, { actor: OPPONENT, llm: llmEnabled ? {} : null })
        action = decision.action
        if (!cancelled) {
          if (decision.source === 'fallback' && isLlmBreakerOpen(game)) {
            // 3rd failure in a row: flip the toggle to Offline Bot instead of failing on every move
            setLlmTripped(true)
            showNotice(`LLM opponent failed 3 times in a row (${decision.warning}) Switched to the Offline Bot – click LLM Opponent to try again.`, { popup: false })
          } else if (decision.source === 'fallback') {
            showNotice(`LLM opponent unavailable (${decision.warning}) The offline bot played this move.`, { popup: false })
          } else if (decision.reasoning) {
            game.state.log(`💭 ${decision.reasoning}`)
          }
        }
      } catch (err) {
        // If the game moved on while the opponent was "thinking" (cancelled), its answer no longer matters
        if (!cancelled) console.error('Opponent could not choose an action', err)
        return
      }
      if (cancelled) return
      try {
        game.dispatch(action, OPPONENT)
      } catch (err) {
        // Should not happen (the action came from the engine's own list of valid actions)
        console.error('Opponent action was rejected', action, err)
        const fallback = game.getValidActions(OPPONENT)[0]
        if (fallback) game.dispatch(fallback, OPPONENT)
      }
      bump()
    })()

    return () => { cancelled = true }
  }, [game, version, bump, llmEnabled, showNotice])

  // Dev server only: lets browser tests / the console poke the running game (window.__arena.game)
  useEffect(() => {
    if (import.meta.env.DEV) window.__arena = { game, bump }
  }, [game, bump])

  return {
    game,
    version,
    notice,
    showNotice,
    popup,
    closePopup,
    phaseTips,
    setPhaseTips,
    startGame,
    endGame,
    dispatch,
    undo,
    mutate,
    bump,
    isOpponentThinking: !!game && game.decisionMaker() === OPPONENT,
    llmEnabled,
    llmAvailable: llmStatus.state === 'ready',
    llmNote,
    setLlmEnabled,
  }
}
