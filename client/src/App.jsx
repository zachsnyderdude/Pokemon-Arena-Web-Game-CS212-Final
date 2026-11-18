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
import PlayerMat   from './components/PlayerMat'
import HandRow     from './components/HandRow'
import CardTooltip from './components/CardTooltip'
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
})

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

function buildPlayer(pokemonId, getCard, getDeck) {
  const s    = STARTERS[pokemonId] ?? STARTERS.charizard
  const pick = (ids) => ids.map(id => getCard(id)).filter(Boolean)

  const attackMoves  = pad(pick(s.attack), 4)
  const defenseMoves = pad(pick(s.defense), 2)
  const hand         = pick(s.hand)
  const discard      = pick(s.discard)

  const inPlay = [...attackMoves, ...defenseMoves, ...hand, ...discard].filter(Boolean)
  const usedIds = new Set(inPlay.map(c => c.id))

  // Remaining deck = every other playable card, capped so the whole deck is 60.
  const pool = getDeck(pokemonId).filter(c => c.id !== 'pokemonCardBack' && !usedIds.has(c.id))
  const drawPile = shuffle(pool).slice(0, Math.max(0, RULES.DECK_TOTAL - inPlay.length))

  const demo = SHOW_DEMO_EFFECTS ? (DEMO_EFFECTS[pokemonId] ?? {}) : {}

  return {
    hp:    RULES.STARTING_HP,
    maxHp: RULES.MAX_HP_CAP,
    ep:    RULES.STARTING_EP,
    ap:    RULES.STARTING_AP,
    level: 0,
    stats: { attack: 0, specialAttack: 0, defense: 0, specialDefense: 0 },
    mat:   { attackMoves, defenseMoves },
    hand,
    discard,
    drawPile,
    statusEffects: demo.statusEffects ?? {},
    tokens:        demo.tokens ?? {},
  }
}

/* ─── Phase banner ──────────────────────────────────────────────────── */
function PhaseBanner({ phase, onJump, onNext }) {
  return (
    <div className={`
      relative z-30 flex items-center justify-between gap-4 px-4 py-1.5
      bg-gradient-to-r ${PHASE_COLOUR[phase] ?? 'from-neutral-900/80 to-neutral-800/60'}
      border-y border-white/10 backdrop-blur-sm
    `}>
      <span className="text-white/90 font-bold tracking-wide text-xs sm:text-sm truncate">
        {PHASE_LABEL[phase] ?? phase}
      </span>

      <div className="flex items-center gap-2 shrink-0">
        {phase !== 'SETUP' && phase !== 'GAME_OVER' && (
          <button
            onClick={onNext}
            className="px-3 py-0.5 rounded bg-yellow-400 text-black text-[11px] font-black hover:bg-yellow-300 active:scale-95 transition-all"
          >
            Next Phase ▶
          </button>
        )}
        <div className="hidden lg:flex gap-1">
          {PHASES.map(p => (
            <button
              key={p}
              onClick={() => onJump(p)}
              className={`
                px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider transition-all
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
function MatArea({ children }) {
  return (
    <div
      className="flex-1 min-h-0 flex items-center justify-center"
      style={{ containerType: 'size' }}
    >
      {children}
    </div>
  )
}

/* ─── Root App ──────────────────────────────────────────────────────── */
export default function App() {
  const [phase,           setPhase]           = useState('SETUP')
  const [playerPokemon,   setPlayerPokemon]   = useState('charizard')
  const [opponentPokemon, setOpponentPokemon] = useState('gengar')
  const [selectedCardId,  setSelectedCardId]  = useState(null)
  const [hoveredCard,     setHoveredCard]     = useState(null)
  const [players,         setPlayers]         = useState(null) // { player, opponent }
  const [turn,            setTurn]            = useState({ drewFree: false, placed: false })

  const { registry, getCard, getDeck } = useCardRegistry()

  useDeckPreloader(playerPokemon, phase)

  // (Re)build both sides whenever the Pokémon choice changes during SETUP.
  useEffect(() => {
    if (!registry || phase !== 'SETUP') return
    setPlayers({
      player:   buildPlayer(playerPokemon,   getCard, getDeck),
      opponent: buildPlayer(opponentPokemon, getCard, getDeck),
    })
  }, [registry, phase, playerPokemon, opponentPokemon, getCard, getDeck])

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
    }
    setSelectedCardId(null)
    setPhase(next)
  }, [])

  function nextPhase() {
    if (phase === 'SETUP' || phase === 'GAME_OVER') return
    enterPhase(phase === 'TURN_END' ? 'UPKEEP' : PHASES[PHASES.indexOf(phase) + 1])
  }

  /* ── Derived: what the player can do right now ── */
  const player   = players?.player   ?? null
  const opponent = players?.opponent ?? null

  const selectedCard = player?.hand.find(c => c.id === selectedCardId) ?? null

  const canDraw = !!player && player.drawPile.length > 0 && (
    (phase === 'UPKEEP' && !turn.drewFree) ||
    (phase === 'MAIN'   && player.ep >= RULES.EXTRA_DRAW_EP)
  )

  const selectedZone = zoneForCard(selectedCard)
  const placeZone = (
    player && selectedZone && phase === 'MAIN' && !turn.placed && player.ep >= RULES.PLACE_EP_COST
  ) ? selectedZone : null

  /* ── Actions ── */
  function handleDeckClick() {
    if (!canDraw) return
    const free = phase === 'UPKEEP'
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

  function handleHandCardClick(card) {
    setSelectedCardId(prev => (prev === card?.id ? null : card?.id))
  }

  function handleSlotClick(zone, index) {
    if (!placeZone || zone !== placeZone) return
    setPlayers(p => {
      const pl   = p.player
      const card = pl.hand.find(c => c.id === selectedCardId)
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
    setSelectedCardId(null)
  }

  const toMatState = (p) => p && ({
    hp: p.hp, maxHp: p.maxHp, ep: p.ep, ap: p.ap, level: p.level, stats: p.stats,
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

      {/* Big card preview (follows whichever card is hovered) */}
      <CardTooltip card={hoveredCard} />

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
          {/* Opponent hand — face down */}
          <HandRow
            hand={opponent.hand}
            label="Opponent hand"
            faceDown
            size="sm"
            maxHand={RULES.MAX_HAND_SIZE}
          />

          {/* Opponent mat — turned 180° to face the player */}
          <MatArea>
            <PlayerMat
              pokemonId={opponentPokemon}
              playerLabel="Opponent"
              flipped
              playerState={toMatState(opponent)}
              isActive={opponentActive}
              onHover={setHoveredCard}
            />
          </MatArea>

          <PhaseBanner phase={phase} onJump={enterPhase} onNext={nextPhase} />

          {/* Your mat */}
          <MatArea>
            <PlayerMat
              pokemonId={playerPokemon}
              playerLabel="You"
              playerState={toMatState(player)}
              isActive={playerActive}
              canDraw={canDraw}
              onDeckClick={handleDeckClick}
              placeZone={placeZone}
              onSlotClick={handleSlotClick}
              onMatCardClick={(card, zone) => console.log('mat click', zone, card)}
              onHover={setHoveredCard}
            />
          </MatArea>

          {/* Your hand */}
          <HandRow
            hand={player.hand}
            label="Your hand"
            size="md"
            selectedCardId={selectedCardId}
            onCardClick={handleHandCardClick}
            onHover={setHoveredCard}
            maxHand={RULES.MAX_HAND_SIZE}
          />
        </div>
      )}
    </div>
  )
}
