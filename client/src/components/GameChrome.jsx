/**
 * GameChrome.jsx
 *
 * The non-game-rule pieces around the board: phase bar, right-click menu, confirmation dialog,
 * board row / mat layout, Pokémon picker. None of these know any game rules; they only draw
 * what App.jsx tells them and call back with what the player clicked.
 */
import { useEffect } from 'react'
import { CONTROLS_W, SLOT_RESERVE } from './PlayerMat'

/* ─── Phase bar: a narrow column on the LEFT, opposite the hand ─────── */
const PHASE_COLOUR = {
  SETUP:     'from-indigo-900/80  to-indigo-800/60',
  UPKEEP:    'from-sky-900/80     to-sky-800/60',
  MAIN:      'from-teal-900/80    to-teal-800/60',
  ATTACK:    'from-red-900/80     to-red-800/60',
  DEFENSE:   'from-blue-900/80    to-blue-800/60',
  TURN_END:  'from-neutral-900/80 to-neutral-800/60',
  GAME_OVER: 'from-yellow-900/80  to-yellow-800/60',
}

/**
 * @param {string}   phase     engine phase (colours the bar)
 * @param {string}   title     what is happening, e.g. "Your Main Phase"
 * @param {string}   hint      one line of help
 * @param {string}   notice    why the last action was refused
 * @param {boolean}  thinking  the opponent is deciding (shows the indicator)
 * @param {object[]} buttons   [{ label, onClick, tone: 'primary' | 'secondary', disabled }]
 * @param {node}     incoming  info box about an attack you are defending against
 * @param {string[]} log       play-by-play lines (newest last)
 * @param {object}   debug     { onHp(side, delta) } developer HP buttons (dev server only)
 */
export function PhaseBar({
  phase, title, hint, notice, thinking, thinkingText = 'Opponent is taking their turn…', buttons = [], incoming,
  log = [], debug, opponentMode = null, reasoning = null, tips = null, music = null,
}) {
  return (
    <div className={`
      relative z-30 flex flex-col gap-2 shrink-0 w-36 lg:w-44 p-2 rounded-lg overflow-y-auto
      bg-gradient-to-b ${PHASE_COLOUR[phase] ?? 'from-neutral-900/80 to-neutral-800/60'}
      border border-white/10 backdrop-blur-sm custom-scrollbar
    `}>
      <div>
        <div className="text-white font-black tracking-wide text-[12px] leading-snug">{title}</div>
        {hint && <div className="text-white/60 text-[10px] leading-snug mt-0.5">{hint}</div>}
      </div>

      {/* Subtle indicator while the opponent is taking their turn */}
      {thinking && (
        <div
          className="flex items-center gap-2 rounded-md bg-black/40 border border-amber-300/40 px-2 py-1.5"
          role="status"
          aria-live="polite"
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full rounded-full bg-amber-300 opacity-70 animate-ping" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-300" />
          </span>
          <span className="text-amber-100 text-[10px] font-bold leading-tight">{thinkingText}</span>
        </div>
      )}

      {incoming}

      {buttons.map(b => (
        <button
          key={b.label}
          onClick={b.disabled ? undefined : b.onClick}
          aria-disabled={!!b.disabled}
          className={`px-3 py-1.5 rounded text-[11px] font-black text-left transition-all ${
            b.disabled
              ? 'bg-white/10 text-white/35 cursor-not-allowed'
              : b.tone === 'secondary'
                ? 'bg-white/20 text-white hover:bg-white/30 active:scale-95'
                : 'bg-yellow-400 text-black hover:bg-yellow-300 active:scale-95'
          }`}
        >
          {b.label}
        </button>
      ))}

      {notice && (
        <div className="rounded bg-red-900/70 border border-red-400/40 text-red-100 text-[10px] leading-snug px-2 py-1">
          {notice}
        </div>
      )}

      {opponentMode && (
        <div className="mt-auto flex flex-col gap-1">
          <OpponentModeToggle llm={opponentMode.llm} onChange={opponentMode.onChange} available={opponentMode.available} note={opponentMode.note} compact />
          {reasoning && (
            <label className="flex items-center gap-1.5 text-[9px] text-white/55 cursor-pointer select-none">
              <input type="checkbox" checked={reasoning.show} onChange={(e) => reasoning.onChange(e.target.checked)} />
              Show AI reasoning
            </label>
          )}
          {tips && (
            <label className="flex items-center gap-1.5 text-[9px] text-white/55 cursor-pointer select-none" data-phase-tips-toggle>
              <input type="checkbox" checked={tips.show} onChange={(e) => tips.onChange(e.target.checked)} />
              Show phase tips
            </label>
          )}
          {music && <MusicControls music={music} />}
        </div>
      )}

      {log.length > 0 && (
        <div className={`rounded bg-black/30 border border-white/10 p-1.5 ${opponentMode ? '' : 'mt-auto'}`}>
          <div className="text-[9px] text-white/40 uppercase tracking-wider mb-1">Play-by-play</div>
          <div className="flex flex-col gap-0.5">
            {log.map((line, i) => (
              <div
                key={`${log.length}-${i}`}
                className={`text-[10px] leading-snug ${line.startsWith('💭')
                  ? 'text-violet-300/80 italic'
                  : i === log.length - 1 ? 'text-white font-bold' : 'text-white/55'}`}
              >
                {line}
              </div>
            ))}
          </div>
        </div>
      )}

      {debug && (
        <div className="rounded border border-white/10 bg-black/30 p-1">
          <div className="text-[9px] text-white/40 uppercase tracking-wider mb-1">Test HP (dev only)</div>
          <div className="flex flex-wrap gap-1">
            {[['player', -3, 'Me −3'], ['player', 3, 'Me +3'], ['opponent', -3, 'Opp −3']].map(([side, d, label]) => (
              <button
                key={label}
                onClick={() => debug.onHp(side, d)}
                className="px-1.5 py-0.5 rounded bg-white/10 text-white/80 text-[9px] font-bold hover:bg-white/20"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/* Battle music on/off + volume, in the phase bar. `music` comes from hooks/useBattleMusic.js. */
function MusicControls({ music }) {
  if (!music.available) {
    return <div className="text-[9px] text-white/35 leading-snug">🎵 No music files in public/assets/music</div>
  }
  return (
    <div className="flex flex-col gap-0.5" data-music-controls>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => music.setEnabled(!music.enabled)}
          aria-pressed={music.enabled}
          title={music.enabled ? 'Mute music' : 'Play music'}
          className={`px-1.5 py-0.5 rounded text-[9px] font-black transition-colors ${
            music.enabled ? 'bg-yellow-400 text-black hover:bg-yellow-300' : 'bg-white/10 text-white/60 hover:bg-white/20'}`}
        >
          {music.enabled ? '🎵 Music on' : '🔇 Music off'}
        </button>
        <input
          type="range" min="0" max="1" step="0.05"
          value={music.volume}
          onChange={(e) => music.setVolume(e.target.value)}
          disabled={!music.enabled}
          aria-label="Music volume"
          className="w-full min-w-0 accent-yellow-400 disabled:opacity-40"
        />
      </div>
      {music.enabled && music.title && (
        <div className="text-[9px] text-white/40 italic truncate" title={music.title}>♪ {music.title}</div>
      )}
    </div>
  )
}

/* "Pokemon Arena! Rules" link (top right), opens the rules site in a new tab. */
export const RULES_URL = 'https://pokemon-arena-rules.onrender.com/home/overview'
export function RulesLink({ className = '' }) {
  return (
    <a
      href={RULES_URL}
      target="_blank"
      rel="noopener noreferrer"
      data-rules-link
      className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-black/55 border border-yellow-400/60
        text-yellow-300 text-[11px] font-black tracking-wide shadow-lg backdrop-blur-sm
        hover:bg-yellow-400 hover:text-black transition-colors ${className}`}
    >
      📖 Pokemon Arena! Rules
    </a>
  )
}

/* Centered pop-up that stays until closed: why a move was refused (kind 'error'), or what you can do in
 * the phase that just started (kind 'phase'). Closes with the ✕ button, a click outside it, or Escape.
 * Phase tips have a "Don't show phase tips" switch; they can be turned back on in the phase bar. */
export function InfoPopup({ popup, onClose, onDisableTips }) {
  useEffect(() => {
    if (!popup) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [popup, onClose])

  if (!popup) return null
  const isError = popup.kind === 'error'
  return (
    <div className="fixed inset-0 z-[9650] flex items-center justify-center bg-black/50 p-4" onClick={onClose} data-info-popup={popup.kind}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={popup.title}
        className={`relative w-full max-w-md rounded-2xl bg-neutral-900 shadow-2xl p-5 pr-10 border ${
          isError ? 'border-red-400/70' : 'border-yellow-400/60'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          autoFocus
          className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-white/10 text-white/80 font-black hover:bg-white/25 leading-none"
        >
          ✕
        </button>
        <div className={`text-lg font-black mb-2 ${isError ? 'text-red-300' : 'text-yellow-300'}`}>
          {isError ? '⚠️ ' : '📋 '}{popup.title}
        </div>
        {isError ? (
          <div className="text-sm text-white/85 leading-snug">{popup.lines.join(' ')}</div>
        ) : (
          <ul className="flex flex-col gap-1.5 text-sm text-white/85 leading-snug list-disc pl-4">
            {popup.lines.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
        )}
        {!isError && onDisableTips && (
          <button
            type="button"
            onClick={onDisableTips}
            className="mt-4 text-[11px] text-white/50 underline hover:text-white/80"
          >
            Don’t show phase tips (turn them back on in the left panel)
          </button>
        )}
      </div>
    </div>
  )
}

/* Small pop-up at the mouse after a right click on a card:
 *   mat attack card → [Attack] [Cancel]     (red)
 *   mat defense card → [Defend] [Cancel]    (blue)
 *   hand card → [Sell] [Discard] [Use?] [Cancel]   (gold; Use only for item cards)
 * Clicking anywhere else closes it. */
export function CardContextMenu({ menu, onChoose, onCancel, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!menu) return null
  const colour = menu.kind === 'attack' ? '#ef4444' : menu.kind === 'defense' ? '#3b82f6' : '#facc15'
  const textOn = menu.kind === 'hand' ? '#1a1300' : '#fff'
  const rows = (menu.options?.length ?? 1) + 2     // title + options + Cancel

  return (
    <>
      {/* invisible backdrop: any outside click (left or right) closes the menu */}
      <div
        className="fixed inset-0 z-[9500]"
        onClick={onClose}
        onContextMenu={(e) => { e.preventDefault(); onClose() }}
      />
      <div
        className="fixed z-[9600] flex flex-col rounded-lg overflow-hidden shadow-2xl bg-neutral-900/95 border"
        style={{
          left: Math.min(menu.x, window.innerWidth - 150),
          top:  Math.min(menu.y, window.innerHeight - 20 - rows * 34),
          minWidth: 130,
          borderColor: colour,
        }}
      >
        <div className="px-3 py-1 text-[10px] font-bold text-white/60 truncate" style={{ borderBottom: `1px solid ${colour}55` }}>
          {menu.card.name}
        </div>
        {(menu.options ?? []).map(o => (
          <button
            key={o.key}
            onClick={() => onChoose(o.key)}
            className="px-3 py-1.5 text-left text-sm font-black hover:brightness-125"
            style={{ background: colour, color: textOn }}
          >
            {o.label}
          </button>
        ))}
        <button
          onClick={onCancel}
          className="px-3 py-1.5 text-left text-sm font-bold text-white/80 hover:bg-white/10"
        >
          Cancel
        </button>
      </div>
    </>
  )
}

/* Centered dialog that asks before AP / EP are spent (or a card is sold, discarded, used …). */
export function ConfirmDialog({ confirm, onYes, onNo }) {
  useEffect(() => {
    if (!confirm) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onNo() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirm, onNo])

  if (!confirm) return null
  return (
    <div className="fixed inset-0 z-[9700] flex items-center justify-center bg-black/60 p-4" onClick={onNo}>
      <div
        className="w-full max-w-sm rounded-2xl bg-neutral-900 border border-yellow-400/60 shadow-2xl p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-lg font-black text-yellow-300 mb-2">{confirm.title}</div>
        <div className="flex flex-col gap-1 text-sm text-white/85 mb-4">
          {confirm.lines.map((line, i) => <div key={i}>{line}</div>)}
        </div>
        <div className="flex gap-2 justify-end">
          <button onClick={onNo} className="px-4 py-1.5 rounded-lg bg-white/10 text-white/80 font-bold hover:bg-white/20">
            Cancel
          </button>
          <button
            onClick={onYes}
            autoFocus
            className="px-4 py-1.5 rounded-lg bg-yellow-400 text-black font-black hover:bg-yellow-300 active:scale-95"
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  )
}

/* A question from a card ("Pay 1 AP to use Rocky Helmet?", "Which card do you keep?").
 * The engine describes the question (game.questions); this only shows it. The pop-up looks like the
 * confirmation pop-ups. Answering goes on to the next question, and finally to the main confirmation.
 *   confirm  -> Yes / No          pick -> one button per choice
 *   required questions cannot be skipped: Cancel stops the whole action. */
export function QuestionDialog({ question }) {
  const onCancel = question ? question.onCancel : null
  useEffect(() => {
    if (!onCancel) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onCancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  if (!question) return null
  const { q, onAnswer, onSkip } = question
  const bits = [q.cost && q.cost.ap ? `${q.cost.ap} AP` : null, q.cost && q.cost.ep ? `${q.cost.ep} EP` : null].filter(Boolean)
  const costText = bits.join(' and ')
  const noButton = (
    <button onClick={q.required ? question.onCancel : onSkip} className="px-4 py-1.5 rounded-lg bg-white/10 text-white/80 font-bold hover:bg-white/20">
      {q.required ? 'Cancel' : (q.kind === 'pick' ? 'No thanks' : 'No')}
    </button>
  )
  return (
    <div className="fixed inset-0 z-[9700] flex items-center justify-center bg-black/60 p-4" onClick={question.onCancel} data-question={q.key}>
      <div
        className="w-full max-w-sm max-h-[85vh] overflow-y-auto rounded-2xl bg-neutral-900 border border-yellow-400/60 shadow-2xl p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-lg font-black text-yellow-300 mb-2">{q.title}</div>
        <div className="flex flex-col gap-1 text-sm text-white/85 mb-4">
          <div>{q.text}</div>
          {costText && <div className="text-yellow-300 font-bold">Cost: {costText}</div>}
        </div>
        {q.kind === 'pick' ? (
          <div className="flex flex-col gap-1.5 mb-3">
            {q.choices.map(ch => (
              <button
                key={String(ch.value)}
                onClick={() => onAnswer(ch.value)}
                className="px-3 py-1.5 rounded-lg bg-yellow-400/90 text-black font-bold text-left hover:bg-yellow-300 active:scale-95"
              >
                {ch.label}{costText ? ` (${costText})` : ''}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex gap-2 justify-end">
          {noButton}
          {q.kind === 'confirm' && (
            <button
              onClick={() => onAnswer(true)}
              autoFocus
              className="px-4 py-1.5 rounded-lg bg-yellow-400 text-black font-black hover:bg-yellow-300 active:scale-95"
            >
              {costText ? `Yes — pay ${costText}` : 'Yes'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/* Switch between the LLM opponent and the offline bot (the offline bot makes no API calls, so testing
 * does not use up the free daily request limit). */
export function OpponentModeToggle({ llm, onChange, compact = false, available = true, note = null }) {
  const option = (value, label) => {
    const blocked = value && !available       // the LLM option cannot be chosen without an API key
    return (
    <button
      type="button"
      onClick={blocked ? undefined : () => onChange(value)}
      disabled={blocked}
      aria-pressed={llm === value}
      title={blocked ? note || undefined : undefined}
      data-opponent-mode={value ? 'llm' : 'offline'}
      className={`px-2 py-1 font-black transition-colors ${blocked
        ? 'bg-white/5 text-white/30 cursor-not-allowed'
        : llm === value ? 'bg-yellow-400 text-black' : 'bg-white/10 text-white/70 hover:bg-white/20'}`}
      style={{ fontSize: compact ? 10 : 13 }}
    >
      {label}
    </button>
    )
  }
  return (
    <div className={compact ? '' : 'flex flex-col items-center gap-2'}>
      {!compact && <span className="text-white/50 text-xs font-bold uppercase tracking-widest">Opponent brain</span>}
      {compact && <div className="text-[9px] text-white/40 uppercase tracking-wider mb-0.5">Opponent</div>}
      <div className="inline-flex rounded-lg overflow-hidden border border-white/20">
        {option(true, 'LLM Opponent')}
        {option(false, 'Offline Bot')}
      </div>
      {note && (
        <div data-llm-note className={`text-amber-200/90 leading-snug ${compact ? 'text-[9px] mt-0.5' : 'text-xs'}`}>{note}</div>
      )}
    </div>
  )
}

/* Umbreon's Synchronize: "you inflicted a status effect on Umbreon: pay 3 EP, or get it too".
 * It cannot be dismissed: the game waits for the answer. The pay button is greyed out (with the reason)
 * when the player has fewer than 3 EP. */
export function SyncDialog({ prompt, statusLabel, onPay, onDecline }) {
  if (!prompt) return null
  return (
    <div className="fixed inset-0 z-[9800] flex items-center justify-center bg-black/70 p-4" data-sync-dialog>
      <div className="w-full max-w-sm rounded-2xl bg-neutral-900 border-2 border-slate-300/70 shadow-2xl p-4">
        <div className="text-lg font-black text-slate-200 mb-2">Synchronize!</div>
        <div className="flex flex-col gap-1.5 text-sm text-white/85 mb-4">
          <div>
            You inflicted <b className="text-yellow-300">{statusLabel}</b> on Umbreon. Umbreon&apos;s Synchronize passes the
            same status effect back to you unless you pay <b>{prompt.cost} EP</b>.
          </div>
          <div className="text-white/60 text-xs">Your EP: {prompt.ep}</div>
        </div>
        <div className="flex flex-col gap-2">
          <button
            onClick={prompt.canPay ? onPay : undefined}
            aria-disabled={!prompt.canPay}
            disabled={!prompt.canPay}
            className={`px-4 py-2 rounded-lg font-black text-left ${prompt.canPay
              ? 'bg-yellow-400 text-black hover:bg-yellow-300 active:scale-95'
              : 'bg-white/10 text-white/35 cursor-not-allowed'}`}
          >
            Pay {prompt.cost} EP to avoid {statusLabel}
          </button>
          {!prompt.canPay && (
            <div className="text-xs text-red-300 -mt-1">
              You can&apos;t afford it: you don&apos;t have enough EP (you need {prompt.cost} EP and have {prompt.ep}).
            </div>
          )}
          <button
            onClick={onDecline}
            autoFocus={!prompt.canPay}
            className="px-4 py-2 rounded-lg bg-white/15 text-white font-bold text-left hover:bg-white/25 active:scale-95"
          >
            Take {statusLabel} too
          </button>
        </div>
      </div>
    </div>
  )
}

/* One board row: [left bar] [mat] [hand] — mirrored for the opponent so
 * their hand/bar sit on the sides that match the way their mat faces. */
export function BoardRow({ side, mirrored = false, grow = 1, children }) {
  // `grow` is the row's share of the screen height: the player whose turn it is gets a bigger row (and so a
  // bigger mat: everything on a mat is sized from the mat's own width, so all of it scales together).
  return (
    <div
      className={`min-h-0 flex gap-2 px-2 py-1 ${mirrored ? 'flex-row-reverse' : 'flex-row'}`}
      style={{ containerType: 'size', flex: `${grow} 1 0%`, transition: 'flex-grow 0.5s ease' }}
      data-side={side}
    >
      {children}
    </div>
  )
}

/* Each mat gets an area; the mat inside is scaled to fit it completely.
 * `shift` (+1 / -1) staggers the two mats on purpose: the opponent's mat sits
 * left and yours sits right by a clear 7% of the area width. The shift is
 * capped by the free space so a mat never runs into the bar or hand. */
const MAT_STAGGER = '7cqw'
export function MatArea({ children, shift = 0, reserveRight = false, reserveLeft = false, dim = false }) {
  // Both mats are drawn narrower than the area so the player's Held / Use / Sell slots fit on its left.
  const free = `calc((100cqw - ${SLOT_RESERVE} * min(100cqw / ${SLOT_RESERVE}, 100cqh * 16 / 9)) / 2)`
  // Room for the Level Up / "+" column next to the player's mat; the opponent's
  // mat reserves the same width on the other side so both mats stay the same size.
  const reserve = `calc(${CONTROLS_W} + 1.2rem)`
  return (
    <div
      className="flex-1 min-w-0 min-h-0 flex items-center justify-center"
      style={{
        containerType: 'size',
        paddingRight: reserveRight ? reserve : undefined,
        paddingLeft:  reserveLeft  ? reserve : undefined,
        // the mat of the player who is NOT acting sits "sunken back"
        filter: dim ? 'brightness(0.8) saturate(0.85)' : 'none',
        transition: 'filter 0.5s ease',
      }}
    >
      <div style={{ transform: shift ? `translateX(calc(${shift} * min(${MAT_STAGGER}, ${free})))` : undefined }}>
        {children}
      </div>
    </div>
  )
}

/* ─── Pokémon selector (before the game) ────────────────────────────── */
export function PokemonSelector({ label, options, selected, onSelect }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <span className="text-white/50 text-xs font-bold uppercase tracking-widest">{label}</span>
      <div className="flex gap-3 flex-wrap justify-center">
        {options.map(p => (
          <button
            key={p.id}
            onClick={() => onSelect(p.id)}
            style={{ borderColor: p.id === selected ? p.colour : 'transparent' }}
            className={`
              flex flex-col items-center gap-1 px-3 py-3 rounded-xl
              border-2 transition-all backdrop-blur-sm
              ${p.id === selected ? 'bg-white/15 shadow-lg scale-105' : 'bg-white/5 hover:bg-white/10'}
            `}
          >
            <img
              src={`/assets/optimized/mats/${p.id}sMat.webp`}
              alt={p.label}
              className="w-32 aspect-video object-contain rounded-md bg-black/30"
            />
            <span className="text-white font-bold text-sm">{p.label}</span>
            <span className="text-white/40 text-[10px]">{p.typing}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
