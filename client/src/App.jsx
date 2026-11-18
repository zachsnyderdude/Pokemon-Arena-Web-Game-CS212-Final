/**
 * App.jsx
 *
 * Root component for Pokémon Arena!
 *
 * Layout (top → bottom):
 *   opponent hand (face down) · opponent mat (turned 180°) · phase banner ·
 *   your mat · your hand
 *
 * The page background image fills any space around the mats. Each mat is
 * scaled to fit its area completely, so it is never cropped.
 *
 * ── IMPORTANT: numbers come from your data, not from this file ───────────
 * Every card shown here is looked up in /assets/cards.json by id, so damage,
 * AP cost, defense values and card types are exactly what is in that file.
 * The only numbers defined in this file are the starting values copied from
 * SPECS_RULES.md (see RULES below).
 *
 * This is still a local, front-end-only stand-in for the real game engine
 * in /src (the engine has not been wired to the client yet). It implements
 * just enough to get past the first turn: Upkeep gains, drawing, and placing
 * a move on the mat.
 */
import { useState, useEffect, useCallback } from 'react'
import PlayerMat, { CONTROLS_W } from './components/PlayerMat'
import HandRow     from './components/HandRow'
import CardOverlay, { BonusLine } from './components/CardOverlay'
import { STAT_LABEL } from './data/rulesText'
import { cardBonuses } from './data/combatBonuses'
import { useDeckPreloader } from './hooks/useDeckPreloader'
import { useCardRegistry }  from './hooks/useCardRegistry'

/* ─── Rule values — copied from SPECS_RULES.md / src/Constants.js ───── */
const RULES = Object.freeze({
  STARTING_HP:   20,
  MAX_HP_CAP:    30,   // Starting HP + 10
  STARTING_EP:   5,
  STARTING_AP:   5,
  MAX_HAND_SIZE: 5,
  DECK_TOTAL:    60,   // 20 attack + 12 defense + 28 items
  UPKEEP_EP:     3,
  UPKEEP_AP:     2,
  PLACE_EP_COST: 2,
  PLACE_AP_GAIN: 1,
  EXTRA_DRAW_EP: 3,
  LEVEL_EP:      5,    // level up costs 5 EP and 5 AP
  LEVEL_AP:      5,
  LEVEL_HEAL:    3,
  MAX_LEVEL:     8,
  MAX_STAT:      6,
})

/* Testing aid: HP ± buttons in the phase bar, so Blaze (Charizard at or below
 * 1/4 HP) and the HP → game-over link can be tried before combat is wired up. */
const SHOW_DEBUG_HP = true

/* Turn order from the rulebook (Section 4) */
const PHASES = ['SETUP', 'UPKEEP', 'MAIN', 'ATTACK', 'DEFENSE', 'TURN_END', 'GAME_OVER']

const PHASE_LABEL = {
  SETUP:     '🎴 Setup — choose your Pokémon',
  UPKEEP:    '📤 Upkeep — gain 3 EP and 2 AP, draw 1 card',
  MAIN:      '🛠️ Main Phase — place a move (2 EP), draw extra (3 EP), refine, sell, use an item',
  ATTACK:    '💥 Attacking Phase — perform one attack',
  DEFENSE:   '🛡️ Defensive Phase — opponent is attacking',
  TURN_END:  '🔄 Turn End — finish with 5 or fewer cards in hand',
  GAME_OVER: '🏆 Game Over',
}

const PHASE_COLOUR = {
  SETUP:     'from-indigo-900/80  to-indigo-800/60',
  UPKEEP:    'from-sky-900/80     to-sky-800/60',
  MAIN:      'from-teal-900/80    to-teal-800/60',
  ATTACK:    'from-red-900/80     to-red-800/60',
  DEFENSE:   'from-blue-900/80    to-blue-800/60',
  TURN_END:  'from-neutral-900/80 to-neutral-800/60',
  GAME_OVER: 'from-yellow-900/80  to-yellow-800/60',
}

/* ─── Starting cards for the on-screen test board (ids from cards.json) ─ */
const STARTERS = {
  charizard: {
    attack:  ['flamethrower', 'fireBlast', 'dragonClaw'],
    defense: ['defenseCurl'],
    hand:    ['airSlash', 'rareCandy', 'potion', 'refresh', 'tackle'],
    discard: ['ember'],
  },
  gengar: {
    attack:  ['shadowBall', 'poisonJab'],
    defense: ['doubleTeam'],
    hand:    ['hex', 'sludgeBomb', 'potion', 'superPotion', 'scratch'],
    discard: [],
  },
  pikachu: {
    attack:  ['thunderbolt', 'spark'],
    defense: ['lightScreen'],
    hand:    ['voltTackle', 'quickAttack', 'potion', 'defenseCurl', 'nuzzle'],
    discard: [],
  },
  umbreon: {
    attack:  ['bite', 'crunch'],
    defense: ['refresh'],
    hand:    ['snarl', 'hyperVoice', 'potion', 'doubleTeam', 'knockOff'],
    discard: [],
  },
}

/* One status + token per side so the token/status info tips can be tested.
 * Set to false for a clean start. */
const SHOW_DEMO_EFFECTS = true
const DEMO_EFFECTS = {
  charizard: { statusEffects: { burn: 1 },   tokens: { attackBoost: 1 } },
  gengar:    { statusEffects: { poison: 1 }, tokens: { epDrain: 1 } },
  pikachu:   { statusEffects: {},            tokens: { apBoost: 1 } },
  umbreon:   { statusEffects: {},            tokens: {} },
}

const POKEMON_OPTIONS = [
  { id: 'charizard', label: 'Charizard', colour: '#f97316', typing: 'Fire / Flying' },
  { id: 'gengar',    label: 'Gengar',    colour: '#a855f7', typing: 'Ghost / Poison' },
  { id: 'pikachu',   label: 'Pikachu',   colour: '#eab308', typing: 'Electric' },
  { id: 'umbreon',   label: 'Umbreon',   colour: '#94a3b8', typing: 'Dark' },
]

/* ─── Helpers ───────────────────────────────────────────────────────── */
function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const pad = (arr, n) => Array.from({ length: n }, (_, i) => arr[i] ?? null)

function zoneForCard(card) {
  if (!card) return null
  if (card.cardType === 'attack'  || card.cardType === 'specialAttack')  return 'attack'
  if (card.cardType === 'defense' || card.cardType === 'specialDefense') return 'defense'
  return null
}

/* How many General cards each deck uses per card type (SPECS section 2):
 * 5 Atk + 5 Sp Atk + 3 Def + 3 Sp Def = 16 of the 18 General cards. */
const GENERAL_PER_TYPE = { attack: 5, specialAttack: 5, defense: 3, specialDefense: 3 }
const DECK_ITEM_COUNT = 28

/* Randomly keep `count` cards, but never drop one whose id is in `required`. */
function keepRandom(cards, count, required) {
  const must  = cards.filter(c => required.has(c.id))
  const extra = shuffle(cards.filter(c => !required.has(c.id)))
  return [...must, ...extra].slice(0, Math.max(count, must.length))
}

/* Builds a full 60-card deck: the Pokémon's 16 own cards + 16 random General
 * cards + 28 random Items (the card back is never part of a deck). */
function buildDeckCards(pokemonId, getSection, required) {
  const own = Object.values(getSection(`${pokemonId}sCards`))

  const generalAll = Object.values(getSection('generalCards'))
  const generalPicked = Object.entries(GENERAL_PER_TYPE).flatMap(([type, n]) =>
    keepRandom(generalAll.filter(c => c.cardType === type), n, required))

  const itemsAll = Object.values(getSection('itemCards')).filter(c => c.cardType === 'item')
  const itemsPicked = keepRandom(itemsAll, DECK_ITEM_COUNT, required)

  return [...own, ...generalPicked, ...itemsPicked]
}

function buildPlayer(pokemonId, getCard, getSection) {
  const s    = STARTERS[pokemonId] ?? STARTERS.charizard
  const pick = (ids) => ids.map(id => getCard(id)).filter(Boolean)

  const attackMoves  = pad(pick(s.attack), 4)
  const defenseMoves = pad(pick(s.defense), 2)
  const hand         = pick(s.hand)
  const discard      = pick(s.discard)

  const inPlay = [...attackMoves, ...defenseMoves, ...hand, ...discard].filter(Boolean)
  const usedIds = new Set(inPlay.map(c => c.id))

  // Whole deck is 60 cards (random General + Item picks; starters always kept).
  // Everything not already in hand / on the mat / discarded forms the draw pile.
  const fullDeck = buildDeckCards(pokemonId, getSection, usedIds)
  const drawPile = shuffle(fullDeck.filter(c => !usedIds.has(c.id)))

  const demo = SHOW_DEMO_EFFECTS ? (DEMO_EFFECTS[pokemonId] ?? {}) : {}

  return {
    hp:    RULES.STARTING_HP,
    maxHp: RULES.MAX_HP_CAP,
    ep:    RULES.STARTING_EP,
    ap:    RULES.STARTING_AP,
    level: 0,
    statPoints: 0,   // unspent points earned by levelling up
    stats: { attack: 0, specialAttack: 0, defense: 0, specialDefense: 0 },
    mat:   { attackMoves, defenseMoves },
    hand,
    discard,
    drawPile,
    statusEffects: demo.statusEffects ?? {},
    tokens:        demo.tokens ?? {},
  }
}

/* ─── Phase bar: a narrow column on the LEFT, opposite the hand ─────── */
function PhaseBar({
  phase, notice, attackCard, defenseCard, attackBonus, defenseBonus,
  undoLabel, onUndo, onHp, onJump, onNext,
}) {
  return (
    <div className={`
      relative z-30 flex flex-col gap-2 shrink-0 w-36 lg:w-44 p-2 rounded-lg overflow-y-auto
      bg-gradient-to-b ${PHASE_COLOUR[phase] ?? 'from-neutral-900/80 to-neutral-800/60'}
      border border-white/10 backdrop-blur-sm custom-scrollbar
    `}>
      <span className="text-white/90 font-bold tracking-wide text-[11px] leading-snug">
        {PHASE_LABEL[phase] ?? phase}
      </span>

      {phase !== 'SETUP' && phase !== 'GAME_OVER' && (
        <button
          onClick={onNext}
          className="px-3 py-1 rounded bg-yellow-400 text-black text-[11px] font-black hover:bg-yellow-300 active:scale-95 transition-all"
        >
          Next Phase ▶
        </button>
      )}

      {attackCard && (
        <div className="rounded bg-red-900/60 border border-red-400/50 text-red-100 text-[10px] leading-snug px-2 py-1">
          ⚔️ Attack chosen: <b>{attackCard.name}</b>{attackCard.apCost != null && ` (${attackCard.apCost} AP)`}
          {attackBonus?.kind === 'damage' && attackBonus.base > 0 && (
            <div>Damage: <BonusLine b={attackBonus} /></div>
          )}
        </div>
      )}
      {defenseCard && (
        <div className="rounded bg-blue-900/60 border border-blue-400/50 text-blue-100 text-[10px] leading-snug px-2 py-1">
          🛡️ Defense chosen: <b>{defenseCard.name}</b>{defenseCard.apCost != null && ` (${defenseCard.apCost} AP)`}
          {defenseBonus?.kind === 'block' && defenseBonus.base > 0 && (
            <div>Blocks: <BonusLine b={defenseBonus} /></div>
          )}
        </div>
      )}

      {phase !== 'SETUP' && phase !== 'GAME_OVER' && (
        <button
          onClick={onUndo}
          aria-disabled={!undoLabel}
          title={undoLabel ? `Undo: ${undoLabel}` : 'Nothing to undo'}
          className={`px-3 py-1 rounded text-[11px] font-black text-left transition-all ${
            undoLabel
              ? 'bg-sky-400 text-black hover:bg-sky-300 active:scale-95'
              : 'bg-white/10 text-white/35 cursor-not-allowed'
          }`}
        >
          ↩ Undo{undoLabel && <div className="font-bold text-[9px] opacity-80 truncate">{undoLabel}</div>}
        </button>
      )}

      {notice && (
        <div className="rounded bg-red-900/70 border border-red-400/40 text-red-100 text-[10px] leading-snug px-2 py-1">
          {notice}
        </div>
      )}

      {SHOW_DEBUG_HP && phase !== 'SETUP' && phase !== 'GAME_OVER' && (
        <div className="rounded border border-white/10 bg-black/30 p-1 mt-auto">
          <div className="text-[9px] text-white/40 uppercase tracking-wider mb-1">Test HP</div>
          <div className="flex flex-wrap gap-1">
            {[['player', -3, 'Me −3'], ['player', 3, 'Me +3'], ['opponent', -3, 'Opp −3']].map(([side, d, label]) => (
              <button
                key={label}
                onClick={() => onHp(side, d)}
                className="px-1.5 py-0.5 rounded bg-white/10 text-white/80 text-[9px] font-bold hover:bg-white/20"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1">
        {PHASES.map(p => (
          <button
            key={p}
            onClick={() => onJump(p)}
            className={`
              px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider transition-all text-left
              ${p === phase
                ? 'bg-white/20 text-white ring-1 ring-white/40'
                : 'bg-white/5 text-white/40 hover:bg-white/10 hover:text-white/70'}
            `}
          >
            {p.replace('_', ' ')}
          </button>
        ))}
      </div>
    </div>
  )
}

/* Small pop-up at the mouse after a right click on a mat card:
 * [Attack | Defend] and [Cancel]. Clicking anywhere else closes it. */
function CardContextMenu({ menu, onChoose, onCancel, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!menu) return null
  const isAttack = menu.kind === 'attack'
  const colour = isAttack ? '#ef4444' : '#3b82f6'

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
          top:  Math.min(menu.y, window.innerHeight - 90),
          minWidth: 130,
          borderColor: colour,
        }}
      >
        <div className="px-3 py-1 text-[10px] font-bold text-white/60 truncate" style={{ borderBottom: `1px solid ${colour}55` }}>
          {menu.card.name}
        </div>
        <button
          onClick={onChoose}
          className="px-3 py-1.5 text-left text-sm font-black text-white hover:brightness-125"
          style={{ background: colour }}
        >
          {isAttack ? 'Attack' : 'Defend'}
        </button>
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

/* Centered dialog that asks before AP / EP are spent. */
function ConfirmDialog({ confirm, onYes, onNo }) {
  useEffect(() => {
    if (!confirm) return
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

/* One board row: [left bar] [mat] [hand] — mirrored for the opponent so
 * their hand/bar sit on the sides that match the way their mat faces. */
function BoardRow({ side, mirrored = false, children }) {
  return (
    <div
      className={`flex-1 min-h-0 flex gap-2 px-2 py-1 ${mirrored ? 'flex-row-reverse' : 'flex-row'}`}
      style={{ containerType: 'size' }}
      data-side={side}
    >
      {children}
    </div>
  )
}

/* ─── Pokémon selector (SETUP) ──────────────────────────────────────── */
function PokemonSelector({ label, selected, onSelect }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <span className="text-white/50 text-xs font-bold uppercase tracking-widest">{label}</span>
      <div className="flex gap-3 flex-wrap justify-center">
        {POKEMON_OPTIONS.map(p => (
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

/* Each mat gets an area; the mat inside is scaled to fit it completely. */
/* `shift` (+1 / -1) staggers the two mats on purpose: the opponent's mat sits
 * left and yours sits right by a clear 7% of the area width. The shift is
 * capped by the free space so a mat never runs into the bar or hand. */
const MAT_STAGGER = '7cqw'
function MatArea({ children, shift = 0, reserveRight = false, reserveLeft = false }) {
  const free = 'calc((100cqw - min(100cqw, 100cqh * 16 / 9)) / 2)'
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
      }}
    >
      <div style={{ transform: shift ? `translateX(calc(${shift} * min(${MAT_STAGGER}, ${free})))` : undefined }}>
        {children}
      </div>
    </div>
  )
}

/* ─── Root App ──────────────────────────────────────────────────────── */
export default function App() {
  const [phase,           setPhase]           = useState('SETUP')
  const [playerPokemon,   setPlayerPokemon]   = useState('charizard')
  const [opponentPokemon, setOpponentPokemon] = useState('gengar')
  const [drag,            setDrag]            = useState(null) // { card, from: 'hand'|'mat', zone?, index? }
  const [menu,            setMenu]            = useState(null) // right-click menu { card, kind, x, y }
  const [selected,        setSelected]        = useState({ attackId: null, defenseId: null })
  const [overlay,         setOverlay]         = useState(null) // { card, side } shown in the big overlay
  const [undoStack,       setUndoStack]       = useState([])   // see pushUndo()
  const [confirm,         setConfirm]         = useState(null) // { title, lines, onConfirm } AP / EP confirmation
  const [notice,          setNotice]          = useState(null) // why a drop was rejected
  const [players,         setPlayers]         = useState(null) // { player, opponent }
  const [turn,            setTurn]            = useState({ drewFree: false, placed: false })

  const { registry, getCard, getSection } = useCardRegistry()

  useDeckPreloader(playerPokemon, phase)

  // (Re)build both sides whenever the Pokémon choice changes during SETUP.
  useEffect(() => {
    if (!registry || phase !== 'SETUP') return
    setPlayers({
      player:   buildPlayer(playerPokemon,   getCard, getSection),
      opponent: buildPlayer(opponentPokemon, getCard, getSection),
    })
  }, [registry, phase, playerPokemon, opponentPokemon, getCard, getSection])

  /* ── Phase flow ── */
  const enterPhase = useCallback((next) => {
    if (next === 'UPKEEP') {
      // Upkeep: gain 3 EP and 2 AP (the free draw is the deck click below).
      setPlayers(p => p && ({
        ...p,
        player: {
          ...p.player,
          ep: p.player.ep + RULES.UPKEEP_EP,
          ap: p.player.ap + RULES.UPKEEP_AP,
        },
      }))
      setTurn({ drewFree: false, placed: false })
      setSelected({ attackId: null, defenseId: null })
    }
    setDrag(null)
    setMenu(null)
    setConfirm(null)
    setUndoStack([])   // undo never goes back across a phase change
    setNotice(null)
    setPhase(next)
  }, [])

  function nextPhase() {
    if (phase === 'SETUP' || phase === 'GAME_OVER') return
    enterPhase(phase === 'TURN_END' ? 'UPKEEP' : PHASES[PHASES.indexOf(phase) + 1])
  }

  /* ── Derived: what the player can do right now ── */
  const player   = players?.player   ?? null
  const opponent = players?.opponent ?? null

  const canDraw = !!player && player.drawPile.length > 0 && (
    (phase === 'UPKEEP' && !turn.drewFree) ||
    (phase === 'MAIN'   && player.ep >= RULES.EXTRA_DRAW_EP)
  )

  // Slots light up only while a card that can legally be placed is being dragged.
  // A hand card costs 2 EP and is limited to 1 per turn; moving a card that is
  // already on the mat is free.
  const draggingCard = drag?.card ?? null
  const draggedZone  = zoneForCard(draggingCard)
  const placeZone = (
    player && draggedZone && phase === 'MAIN' &&
    (drag.from === 'mat' || (!turn.placed && player.ep >= RULES.PLACE_EP_COST))
  ) ? draggedZone : null

  // Hand cards and mat cards can be dragged during the Main Phase only.
  const canDragHand = phase === 'MAIN'
  const canDragMat  = phase === 'MAIN'

  // Red glow = attack card (menu open or chosen); blue glow = defense card.
  const glowIds = {}
  if (selected.attackId)  glowIds[selected.attackId]  = 'red'
  if (selected.defenseId) glowIds[selected.defenseId] = 'blue'
  if (menu) glowIds[menu.card.id] = menu.kind === 'attack' ? 'red' : 'blue'

  const attackCard  = player?.mat.attackMoves.find(c => c?.id === selected.attackId)   ?? null
  const defenseCard = player?.mat.defenseMoves.find(c => c?.id === selected.defenseId) ?? null

  // Everything the bonus text needs to know about a side (stats, HP for Blaze, statuses…)
  const ownerOf = (side) => {
    const p = players?.[side]
    if (!p) return {}
    return {
      pokemonId: side === 'player' ? playerPokemon : opponentPokemon,
      hp: p.hp, maxHp: p.maxHp, ep: p.ep, ap: p.ap, stats: p.stats, statusEffects: p.statusEffects,
    }
  }
  const attackBonus  = cardBonuses(attackCard,  ownerOf('player'))
  const defenseBonus = cardBonuses(defenseCard, ownerOf('player'))

  function showNotice(msg) {
    setNotice(msg)
    setTimeout(() => setNotice(n => (n === msg ? null : n)), 3500)
  }

  /* ── Undo ────────────────────────────────────────────────────────────
   * Remembers the player's state before each *undoable* action: placing,
   * moving or discarding a mat card, levelling up, and spending stat points.
   * It is cleared by anything that cannot be taken back: changing phase,
   * drawing a card (it reveals the deck), or choosing an attack / defense.
   * Undo therefore never goes back a phase and never undoes a chosen attack. */
  function pushUndo(label) {
    setUndoStack(s => [...s.slice(-19), { label, player, turn }])
  }

  function handleUndo() {
    const entry = undoStack[undoStack.length - 1]
    if (!entry) return
    setUndoStack(s => s.slice(0, -1))
    setPlayers(p => ({ ...p, player: entry.player }))
    setTurn(entry.turn)
    setMenu(null)
  }

  /* ── Confirmation: anything that spends AP or EP asks first ── */
  function askConfirm(title, lines, onConfirm) {
    setMenu(null)
    setConfirm({ title, lines, onConfirm })
  }

  /* ── Health: the single place HP changes. Combat will call this when an
   *    attack lands; level-ups heal through the same rule (Poison blocks gains). ── */
  function applyHpChange(side, delta) {
    const pl = players[side]
    if (delta > 0 && (pl.statusEffects?.poison ?? 0) > 0) return showNotice('Poison: this Pokémon cannot gain HP.')
    const hp = Math.max(0, Math.min(pl.maxHp, pl.hp + delta))
    setUndoStack([])
    setPlayers(p => ({ ...p, [side]: { ...p[side], hp } }))
    if (hp === 0) setPhase('GAME_OVER')   // reduce the opponent to 0 HP to win
  }

  /* ── Actions ── */
  function drawTopCard(free) {
    setUndoStack([])
    setPlayers(p => {
      const pl = p.player
      const [top, ...rest] = pl.drawPile
      if (!top) return p
      return {
        ...p,
        player: {
          ...pl,
          hand:     [...pl.hand, top],
          drawPile: rest,
          ep:       free ? pl.ep : pl.ep - RULES.EXTRA_DRAW_EP,
        },
      }
    })
    if (free) setTurn(t => ({ ...t, drewFree: true }))
  }

  function handleDeckClick() {
    if (!canDraw) return
    if (phase === 'UPKEEP') return drawTopCard(true)   // the Upkeep draw is free
    askConfirm('Confirm EP Cost?', [
      `Draw 1 extra card for ${RULES.EXTRA_DRAW_EP} EP.`,
      `EP: ${player.ep} → ${player.ep - RULES.EXTRA_DRAW_EP}`,
    ], () => drawTopCard(false))
  }

  /* A card that is already on the mat is picked up and dropped on an empty
   * slot of the same kind (free), or on the discard pile (no EP / AP). */
  function moveMatCard(dragInfo, zone, index) {
    const key = zone === 'attack' ? 'attackMoves' : 'defenseMoves'
    if (player.mat[key][index]) return
    pushUndo(`Moved ${dragInfo.card.name}`)
    setPlayers(p => {
      const pl = p.player
      const slots = [...pl.mat[key]]
      slots[dragInfo.index] = null
      slots[index] = dragInfo.card
      return { ...p, player: { ...pl, mat: { ...pl.mat, [key]: slots } } }
    })
  }

  function handleDiscardDrop() {
    const dragInfo = drag
    setDrag(null)
    if (!dragInfo) return
    if (dragInfo.from !== 'mat') return showNotice('Cards in your hand can be sold for 1 EP and 1 AP (not dropped on the discard pile yet).')
    if (phase !== 'MAIN')        return showNotice('Mat cards can only be discarded during the Main Phase.')

    pushUndo(`Discarded ${dragInfo.card.name}`)
    const key = dragInfo.zone === 'attack' ? 'attackMoves' : 'defenseMoves'
    setPlayers(p => {
      const pl = p.player
      const slots = [...pl.mat[key]]
      slots[dragInfo.index] = null
      return {
        ...p,
        player: {
          ...pl,
          mat:     { ...pl.mat, [key]: slots },
          discard: [...pl.discard, dragInfo.card],
        },
      }
    })
    // A discarded card can no longer be the chosen attack / defense.
    setSelected(s => ({
      attackId:  s.attackId  === dragInfo.card.id ? null : s.attackId,
      defenseId: s.defenseId === dragInfo.card.id ? null : s.defenseId,
    }))
  }

  /* ── Right click on a mat card: Attack / Defend + Cancel ── */
  function handleCardContext(card, zone, e) {
    const kind = zone === 'attack' ? 'attack' : 'defense'
    // Right clicking a different card acts like pressing Cancel on the card
    // chosen before: its selection (and glow) is dropped and moves to this one.
    setSelected(s => kind === 'attack'
      ? { ...s, attackId:  s.attackId  === card.id ? s.attackId  : null }
      : { ...s, defenseId: s.defenseId === card.id ? s.defenseId : null })
    setMenu({ card, kind, x: e.clientX, y: e.clientY })
  }

  function handleMenuChoose() {
    const { card, kind } = menu
    setMenu(null)
    const isAttack = kind === 'attack'
    if (isAttack  && phase !== 'ATTACK')  return showNotice('You can only choose an attack during the Attacking Phase.')
    if (!isAttack && phase !== 'DEFENSE') return showNotice('You can only choose a defense during the Defensive Phase.')

    const paralysed = (player.statusEffects?.paralysis ?? 0) > 0
    const extra = paralysed ? 1 : 0
    let costLine
    if (card.copiesLastDefense) {
      costLine = `Cost: the copied card's AP cost + ${card.extraAp ?? 1} extra AP${paralysed ? ' + 1 (Paralysis)' : ''}.`
    } else {
      const cost = (card.apCost ?? 0) + extra
      if (player.ap < cost) return showNotice(`${card.name} costs ${cost} AP and you have ${player.ap}.`)
      costLine = `Cost: ${cost} AP${paralysed ? ` (${card.apCost} + 1 Paralysis)` : ''}. AP: ${player.ap} → ${player.ap - cost}`
    }

    askConfirm('Confirm AP Cost?', [
      `${isAttack ? 'Attack' : 'Defend'} with ${card.name}.`,
      costLine,
      `The AP is spent when the ${isAttack ? 'attack is made' : 'defense is used'}.`,
    ], () => {
      setUndoStack([])   // a chosen attack / defense cannot be undone
      setSelected(s => (isAttack ? { ...s, attackId: card.id } : { ...s, defenseId: card.id }))
    })
  }

  function handleMenuCancel() {
    const { card } = menu
    setMenu(null)
    setSelected(s => ({
      attackId:  s.attackId  === card.id ? null : s.attackId,
      defenseId: s.defenseId === card.id ? null : s.defenseId,
    }))
  }

  function placeFromHand(dragged, zone, index) {
    pushUndo(`Placed ${dragged.name}`)
    setPlayers(p => {
      const pl   = p.player
      const card = pl.hand.find(c => c.id === dragged.id)
      if (!card) return p
      const key = zone === 'attack' ? 'attackMoves' : 'defenseMoves'
      if (pl.mat[key][index]) return p
      const slots = [...pl.mat[key]]
      slots[index] = card
      return {
        ...p,
        player: {
          ...pl,
          hand: pl.hand.filter(c => c.id !== card.id),
          mat:  { ...pl.mat, [key]: slots },
          ep:   pl.ep - RULES.PLACE_EP_COST,
          ap:   pl.ap + RULES.PLACE_AP_GAIN,
        },
      }
    })
    setTurn(t => ({ ...t, placed: true }))
  }

  function handleSlotDrop(zone, index) {
    const dragInfo = drag
    const dragged  = dragInfo?.card
    setDrag(null)
    if (!dragged) return

    // Explain why a drop is refused instead of silently ignoring it.
    if (phase !== 'MAIN')                   return showNotice('Moves can only be placed during the Main Phase.')
    if (zoneForCard(dragged) !== zone)      return showNotice(
      zone === 'attack' ? 'Only Attack / Special Attack moves go in attack slots.'
                        : 'Only Defense / Special Defense moves go in defense slots.')
    if (dragInfo.from === 'mat') {
      if (dragInfo.zone === zone) moveMatCard(dragInfo, zone, index)
      return
    }
    if (turn.placed)                        return showNotice('You can only place 1 new move per turn.')
    if (player.ep < RULES.PLACE_EP_COST)    return showNotice(`Placing a move costs ${RULES.PLACE_EP_COST} EP.`)

    askConfirm('Confirm EP Cost?', [
      `Place ${dragged.name} on your mat for ${RULES.PLACE_EP_COST} EP.`,
      `EP: ${player.ep} → ${player.ep - RULES.PLACE_EP_COST}   AP: ${player.ap} → ${player.ap + RULES.PLACE_AP_GAIN} (+${RULES.PLACE_AP_GAIN} AP for placing)`,
    ], () => placeFromHand(dragged, zone, index))
  }

  /* ── Level Up + Stat Points ── */
  function levelUpState() {
    if (!player) return { ok: false, reason: '' }
    if (player.level >= RULES.MAX_LEVEL) return { ok: false, reason: 'Already at the maximum level (8).' }
    if (phase !== 'MAIN') return { ok: false, reason: 'You can level up during your Main Phase.' }
    if (player.ep < RULES.LEVEL_EP || player.ap < RULES.LEVEL_AP) {
      return { ok: false, reason: `Needs ${RULES.LEVEL_EP} EP and ${RULES.LEVEL_AP} AP (you have ${player.ep} EP and ${player.ap} AP).` }
    }
    return { ok: true }
  }

  function handleLevelUp() {
    const st = levelUpState()
    if (!st.ok) return showNotice(st.reason)
    const next = player.level + 1
    const pts  = next <= 4 ? 2 : 1                    // levels 1–4: 2 points, 5–8: 1 point
    askConfirm('Confirm EP and AP Cost?', [
      `Level Up to Level ${next}.`,
      `EP: ${player.ep} → ${player.ep - RULES.LEVEL_EP}   AP: ${player.ap} → ${player.ap - RULES.LEVEL_AP}`,
      `You gain ${pts} Stat Point${pts > 1 ? 's' : ''} and heal ${RULES.LEVEL_HEAL} HP.`,
    ], () => {
      pushUndo(`Level Up to ${next}`)
      setPlayers(p => {
        const pl = p.player
        const poisoned = (pl.statusEffects?.poison ?? 0) > 0
        return {
          ...p,
          player: {
            ...pl,
            level:      next,
            statPoints: pl.statPoints + pts,
            ep:         pl.ep - RULES.LEVEL_EP,
            ap:         pl.ap - RULES.LEVEL_AP,
            hp:         poisoned ? pl.hp : Math.min(pl.maxHp, pl.hp + RULES.LEVEL_HEAL),
          },
        }
      })
    })
  }

  function addStatState(key) {
    if (!player) return { ok: false, reason: '' }
    if (phase !== 'MAIN')            return { ok: false, reason: 'You can spend Stat Points during your Main Phase.' }
    if (player.statPoints <= 0)      return { ok: false, reason: 'No Stat Points to spend. Level up to earn more.' }
    if (player.stats[key] >= RULES.MAX_STAT) return { ok: false, reason: `${STAT_LABEL[key]} is already at the maximum of ${RULES.MAX_STAT}.` }
    return { ok: true }
  }

  function handleAddStat(key) {
    const st = addStatState(key)
    if (!st.ok) return st.reason && showNotice(st.reason)
    pushUndo(`+1 ${STAT_LABEL[key]}`)
    setPlayers(p => {
      const pl = p.player
      return {
        ...p,
        player: { ...pl, statPoints: pl.statPoints - 1, stats: { ...pl.stats, [key]: pl.stats[key] + 1 } },
      }
    })
  }


  const toMatState = (p) => p && ({
    hp: p.hp, maxHp: p.maxHp, ep: p.ep, ap: p.ap, level: p.level, statPoints: p.statPoints, stats: p.stats,
    mat: p.mat, discard: p.discard, deckCount: p.drawPile.length,
    statusEffects: p.statusEffects, tokens: p.tokens,
  })

  const playerActive   = ['UPKEEP', 'MAIN', 'ATTACK', 'TURN_END'].includes(phase)
  const opponentActive = phase === 'DEFENSE'

  return (
    <div
      className="relative flex flex-col h-screen overflow-hidden select-none"
      style={{
        backgroundImage:    "url('/assets/optimized/background/background.webp')",
        backgroundSize:     'cover',
        backgroundPosition: 'center',
        backgroundRepeat:   'no-repeat',
      }}
    >
      {/* Light tint only — keeps the background image clearly visible */}
      <div className="absolute inset-0 bg-black/10 pointer-events-none" />

      {/* Enlarged card (opens on click) with hover tooltips on each printed part */}
      <CardOverlay
        card={overlay?.card ?? null}
        player={overlay ? ownerOf(overlay.side) : {}}
        onClose={() => setOverlay(null)}
      />

      <ConfirmDialog
        confirm={confirm}
        onNo={() => setConfirm(null)}
        onYes={() => { const c = confirm; setConfirm(null); c.onConfirm() }}
      />

      <CardContextMenu
        menu={menu}
        onChoose={handleMenuChoose}
        onCancel={handleMenuCancel}
        onClose={() => setMenu(null)}
      />

      {/* ── SETUP overlay ── */}
      {phase === 'SETUP' && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-black/60 backdrop-blur-sm px-4 overflow-y-auto">
          <h1 className="text-4xl font-black text-white drop-shadow-lg tracking-wide">
            ⚡ Pokémon <span className="text-yellow-400">Arena!</span>
          </h1>

          <PokemonSelector label="Your Pokémon" selected={playerPokemon}   onSelect={setPlayerPokemon} />
          <PokemonSelector label="Opponent"     selected={opponentPokemon} onSelect={setOpponentPokemon} />

          <button
            onClick={() => enterPhase('UPKEEP')}
            disabled={!players}
            className="
              mt-2 px-10 py-3 rounded-2xl bg-yellow-400 text-black font-black text-lg
              shadow-xl hover:bg-yellow-300 active:scale-95 transition-all tracking-wide
              disabled:opacity-50
            "
          >
            {players ? 'Start Battle!' : 'Loading cards…'}
          </button>
        </div>
      )}

      {/* ── GAME OVER overlay ── */}
      {phase === 'GAME_OVER' && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-black/70 backdrop-blur-sm">
          <h1 className="text-5xl font-black text-yellow-400 drop-shadow-lg">🏆 Game Over!</h1>
          <button
            onClick={() => enterPhase('SETUP')}
            className="px-8 py-3 rounded-2xl bg-white/20 text-white font-bold text-lg hover:bg-white/30 transition-all"
          >
            Play Again
          </button>
        </div>
      )}

      {/* ── BOARD ── */}
      {players && (
        <div className="relative z-10 flex flex-col h-full">
          {/* Opponent row — mirrored: their hand sits on THEIR right (screen left) */}
          <BoardRow side="opponent" mirrored>
            <div className="shrink-0 w-36 lg:w-44 flex items-start justify-end p-1">
              <span className="text-white/60 text-[10px] font-bold uppercase tracking-widest">Opponent</span>
            </div>

            <MatArea shift={-1} reserveLeft>
              <PlayerMat
                pokemonId={opponentPokemon}
                playerLabel="Opponent"
                flipped
                playerState={toMatState(opponent)}
                isActive={opponentActive}
                onCardClick={(card) => setOverlay({ card, side: 'opponent' })}
              />
            </MatArea>

            <HandRow
              hand={opponent.hand}
              label="Opponent hand"
              faceDown
              maxHand={RULES.MAX_HAND_SIZE}
            />
          </BoardRow>

          {/* Your row — phase bar on the left, hand on the right */}
          <BoardRow side="player">
            <PhaseBar
              phase={phase}
              notice={notice}
              attackCard={attackCard}
              defenseCard={defenseCard}
              attackBonus={attackBonus}
              defenseBonus={defenseBonus}
              undoLabel={undoStack[undoStack.length - 1]?.label ?? null}
              onUndo={handleUndo}
              onHp={applyHpChange}
              onJump={enterPhase}
              onNext={nextPhase}
            />

            <MatArea shift={1} reserveRight>
              <PlayerMat
                pokemonId={playerPokemon}
                playerLabel="You"
                playerState={toMatState(player)}
                isActive={playerActive}
                canDraw={canDraw}
                onDeckClick={handleDeckClick}
                placeZone={placeZone}
                onSlotDrop={handleSlotDrop}
                onCardClick={(card) => setOverlay({ card, side: 'player' })}
                canDragMat={canDragMat}
                onMatDragStart={(card, zone, index) => setDrag({ card, from: 'mat', zone, index })}
                onMatDragEnd={() => setDrag(null)}
                onDiscardDrop={handleDiscardDrop}
                discardActive={drag?.from === 'mat'}
                onCardContext={handleCardContext}
                glowIds={glowIds}
                controls={{
                  levelUp:    levelUpState(),
                  onLevelUp:  handleLevelUp,
                  addStat:    addStatState,
                  onAddStat:  handleAddStat,
                }}
              />
            </MatArea>

            <HandRow
              hand={player.hand}
              label="Your hand"
              canDrag={canDragHand}
              onCardClick={(card) => setOverlay({ card, side: 'player' })}
              onDragStart={(card) => setDrag({ card, from: 'hand' })}
              onDragEnd={() => setDrag(null)}
              maxHand={RULES.MAX_HAND_SIZE}
            />
          </BoardRow>
        </div>
      )}
    </div>
  )
}
