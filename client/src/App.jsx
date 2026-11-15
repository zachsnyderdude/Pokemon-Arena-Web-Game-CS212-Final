/**
 * App.jsx
 *
 * Root component for Pokémon Arena!
 *
 * Layout:
 *   ┌──────────────────────────────────────────────────────────────┐
 *   │  Opponent PlayerMat  (flipped — top of screen)               │
 *   ├──────────────────────────────────────────────────────────────┤
 *   │  Phase Banner  (center — shows current game phase / action)  │
 *   ├──────────────────────────────────────────────────────────────┤
 *   │  Player PlayerMat   (bottom of screen)                       │
 *   └──────────────────────────────────────────────────────────────┘
 *
 * During development the component ships with fully-populated stub state
 * objects so the UI renders without a backend connection.  Replace the
 * stub objects with real game-state slices once the game engine is wired up.
 */

import { useState } from 'react'
import PlayerMat       from './components/PlayerMat'
import { useDeckPreloader } from './hooks/useDeckPreloader'

/* ─── Game phases (mirrors src/Constants.js GamePhases) ─────────── */
const PHASES = ['SETUP', 'DRAW', 'MAIN', 'COMBAT', 'END', 'GAME_OVER']

/* ─── Stub card helpers ─────────────────────────────────────────── */
function mkCard(id, name, cardType, typing, apCost, baseDamage, baseBlock, imagePath) {
  return { id, name, cardType, typing, apCost, epCost: 0, baseDamage, baseBlock, imagePath, keywords: [], effect: '' }
}

/* ─── Stub player states (stand-ins for real engine output) ──────── */
const STUB_CHARIZARD_STATE = {
  hp: 180, maxHp: 220, ep: 6, ap: 4, level: 3,
  mat: {
    attackMoves: [
      mkCard('flamethrower', 'Flamethrower', 'attack', 'fire', 2, 40, 0,
        '/assets/optimized/charizardsCards/flamethrower.webp'),
      mkCard('fireBlast', 'Fire Blast', 'specialAttack', 'fire', 3, 70, 0,
        '/assets/optimized/charizardsCards/fireBlast.webp'),
      null,
      null,
    ],
    defenseMoves: [
      mkCard('dragonClaw', 'Dragon Claw', 'defense', 'dragon', 1, 0, 25,
        '/assets/optimized/charizardsCards/dragonClaw.webp'),
      null,
    ],
  },
  hand: [
    mkCard('airSlash',   'Air Slash',   'attack',  'flying', 1, 30, 0,
      '/assets/optimized/charizardsCards/airSlash.webp'),
    mkCard('rareCandy',  'Rare Candy',  'item',    null,     0,  0, 0,
      '/assets/optimized/itemCards/rareCandy.webp'),
    mkCard('potion',     'Potion',      'item',    null,     0,  0, 0,
      '/assets/optimized/itemCards/potion.webp'),
  ],
  deck:    { count: 12 },
  discard: [
    mkCard('ember', 'Ember', 'attack', 'fire', 1, 20, 0,
      '/assets/optimized/charizardsCards/ember.webp'),
  ],
  statusEffects: { burn: 1 },
  tokens: { attackBoost: 2 },
}

const STUB_GENGAR_STATE = {
  hp: 95, maxHp: 180, ep: 3, ap: 2, level: 2,
  mat: {
    attackMoves: [
      mkCard('shadowBall', 'Shadow Ball', 'specialAttack', 'ghost', 2, 50, 0,
        '/assets/optimized/gengarsCards/shadowBall.webp'),
      null, null, null,
    ],
    defenseMoves: [null, null],
  },
  hand: [
    mkCard('hypnosis', 'Hypnosis', 'specialAttack', 'psychic', 1, 0, 0,
      '/assets/optimized/gengarsCards/hypnosis.webp'),
    mkCard('curse',    'Curse',    'specialAttack', 'ghost',   2, 0, 0,
      '/assets/optimized/gengarsCards/curse.webp'),
  ],
  deck:    { count: 14 },
  discard: [],
  statusEffects: { poison: 1, confusion: 1 },
  tokens: { epDrain: 1 },
}

/* ─── Phase Banner ───────────────────────────────────────────────── */
const PHASE_LABEL = {
  SETUP:     '🎴 Setup — Choose your Pokémon',
  DRAW:      '📤 Draw Phase',
  MAIN:      '⚔️  Main Phase — Play cards',
  COMBAT:    '💥 Combat Phase',
  END:       '🔄 End Phase — Discard & Pass',
  GAME_OVER: '🏆 Game Over',
}

const PHASE_COLOUR = {
  SETUP:     'from-indigo-900/80  to-indigo-800/60',
  DRAW:      'from-sky-900/80     to-sky-800/60',
  MAIN:      'from-teal-900/80    to-teal-800/60',
  COMBAT:    'from-red-900/80     to-red-800/60',
  END:       'from-neutral-900/80 to-neutral-800/60',
  GAME_OVER: 'from-yellow-900/80  to-yellow-800/60',
}

function PhaseBanner({ phase, onNextPhase }) {
  return (
    <div className={`
      relative z-30 flex items-center justify-between gap-4 px-6 py-2
      bg-gradient-to-r ${PHASE_COLOUR[phase] ?? 'from-neutral-900/80 to-neutral-800/60'}
      border-y border-white/10 backdrop-blur-sm
    `}>
      <span className="text-white/90 font-bold tracking-wide text-sm">
        {PHASE_LABEL[phase] ?? phase}
      </span>

      {/* Dev control: cycle phases */}
      <div className="flex items-center gap-2">
        <span className="text-white/30 text-xs hidden sm:inline">Phase:</span>
        <div className="flex gap-1">
          {PHASES.map(p => (
            <button
              key={p}
              onClick={() => onNextPhase(p)}
              className={`
                px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider transition-all
                ${p === phase
                  ? 'bg-white/20 text-white ring-1 ring-white/40'
                  : 'bg-white/5 text-white/40 hover:bg-white/10 hover:text-white/70'
                }
              `}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ─── Pokémon Selector (shown during SETUP) ───────────────────────── */
const POKEMON_OPTIONS = [
  { id: 'charizard', label: 'Charizard', colour: '#f97316', typing: 'Fire / Flying' },
  { id: 'gengar',    label: 'Gengar',    colour: '#a855f7', typing: 'Ghost / Poison' },
  { id: 'pikachu',   label: 'Pikachu',   colour: '#eab308', typing: 'Electric' },
  { id: 'umbreon',   label: 'Umbreon',   colour: '#475569', typing: 'Dark' },
]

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
              flex flex-col items-center gap-1 px-4 py-3 rounded-xl
              border-2 transition-all backdrop-blur-sm
              ${p.id === selected
                ? 'bg-white/15 shadow-lg scale-105'
                : 'bg-white/5 hover:bg-white/10'
              }
            `}
          >
            <img
              src={`/assets/optimized/mats/${p.id}sMat.webp`}
              alt={p.label}
              className="w-20 h-14 object-cover rounded-md"
            />
            <span className="text-white font-bold text-sm">{p.label}</span>
            <span className="text-white/40 text-[10px]">{p.typing}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/* ─── Root App ───────────────────────────────────────────────────── */
export default function App() {
  const [phase,          setPhase]          = useState('SETUP')
  const [playerPokemon,  setPlayerPokemon]  = useState('charizard')
  const [opponentPokemon,setOpponentPokemon]= useState('gengar')
  const [selectedCardId, setSelectedCardId] = useState(null)

  // Preload the player's deck images during SETUP
  useDeckPreloader(playerPokemon, phase)

  // Derive player states from chosen Pokémon (stub data for dev)
  const playerState   = playerPokemon   === 'charizard' ? STUB_CHARIZARD_STATE : STUB_GENGAR_STATE
  const opponentState = opponentPokemon === 'gengar'    ? STUB_GENGAR_STATE    : STUB_CHARIZARD_STATE

  function handleCardClick(card) {
    setSelectedCardId(prev => (prev === card?.id ? null : card?.id))
  }

  return (
    /*
     * Full-viewport wrapper — background image is set here.
     * The image is served from /assets/optimized/background/background.webp
     * which Vite resolves via publicDir: '../public'.
     */
    <div
      className="relative flex flex-col h-screen overflow-hidden select-none"
      style={{
        backgroundImage:    "url('/assets/optimized/background/background.webp')",
        backgroundSize:     'cover',
        backgroundPosition: 'center',
        backgroundRepeat:   'no-repeat',
      }}
    >
      {/* Subtle dark overlay so the mats and text stay legible */}
      <div className="absolute inset-0 bg-black/40 pointer-events-none" />

      {/* ── SETUP overlay ──────────────────────────────────────────── */}
      {phase === 'SETUP' && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-8 bg-black/60 backdrop-blur-sm px-4">
          <h1 className="text-4xl font-black text-white drop-shadow-lg tracking-wide">
            ⚡ Pokémon <span className="text-yellow-400">Arena!</span>
          </h1>

          <PokemonSelector label="Your Pokémon" selected={playerPokemon} onSelect={setPlayerPokemon} />
          <PokemonSelector label="Opponent"     selected={opponentPokemon} onSelect={setOpponentPokemon} />

          <button
            onClick={() => setPhase('DRAW')}
            className="
              mt-2 px-10 py-3 rounded-2xl bg-yellow-400 text-black font-black text-lg
              shadow-xl hover:bg-yellow-300 active:scale-95 transition-all tracking-wide
            "
          >
            Start Battle!
          </button>
        </div>
      )}

      {/* ── GAME OVER overlay ──────────────────────────────────────── */}
      {phase === 'GAME_OVER' && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-black/70 backdrop-blur-sm">
          <h1 className="text-5xl font-black text-yellow-400 drop-shadow-lg">🏆 Game Over!</h1>
          <button
            onClick={() => setPhase('SETUP')}
            className="px-8 py-3 rounded-2xl bg-white/20 text-white font-bold text-lg hover:bg-white/30 transition-all"
          >
            Play Again
          </button>
        </div>
      )}

      {/* ── MAIN GAME BOARD ────────────────────────────────────────── */}
      <div className="relative z-10 flex flex-col h-full">

        {/* Opponent mat — flipped 180° to face the player */}
        <div className="flex-1 min-h-0">
          <PlayerMat
            pokemonId={opponentPokemon}
            playerLabel="Opponent"
            flipped
            playerState={opponentState}
            selectedCardId={null}
            onCardClick={() => {}}
            onMatCardClick={() => {}}
            phase={phase}
            isActive={false}
          />
        </div>

        {/* Phase banner — center strip */}
        <PhaseBanner phase={phase} onNextPhase={setPhase} />

        {/* Player mat — normal orientation */}
        <div className="flex-1 min-h-0">
          <PlayerMat
            pokemonId={playerPokemon}
            playerLabel="You"
            flipped={false}
            playerState={playerState}
            selectedCardId={selectedCardId}
            onCardClick={handleCardClick}
            onMatCardClick={(card, zone) => console.log('mat click', zone, card)}
            phase={phase}
            isActive={phase === 'MAIN' || phase === 'COMBAT'}
          />
        </div>

      </div>
    </div>
  )
}
