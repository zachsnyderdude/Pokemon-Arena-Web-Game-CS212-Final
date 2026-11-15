/**
 * PlayerMat.jsx
 *
 * Renders the full player mat by displaying the mat image at full size and
 * overlaying interactive elements (cards, dials, tokens) precisely on top of
 * the zones that are printed on the mat image itself.
 *
 * The mat image is 16:9 landscape. All positions are expressed as percentages
 * of the mat's rendered width/height so they scale correctly at any size.
 *
 * Mat zone layout (measured from the mat artwork):
 * ┌──────────────────────────────────────────────────────────────────┐
 * │ Passive │        [ATK1] [ATK2] [ATK3] [ATK4]         │  Stats   │
 * │  box    │                                             │  panel   │
 * ├─────────┼──────────────────────────────────────────────┤         │
 * │ EP/AP   │  [DEF1]  [DEF2]       [DECK]   [DISCARD]   │          │
 * │  area   │                                             │          │
 * └─────────┴──────────────────────────────────────────────┴─────────┘
 *
 * Approximate positions (% of mat image, 1456×816 natural):
 *   Attack slots:  top ~8%, left starts ~16%, each slot ~167px wide / 193px tall
 *   Defense slots: top ~52%, left ~31% and ~47%, each ~167px wide / 213px tall
 *   EP/AP zone:    top ~52%, left ~0%, width ~30%, height ~48%
 *   Deck:          top ~52%, left ~63%, width ~15%, height ~44%
 *   Discard:       top ~52%, left ~79%, width ~20%, height ~44%
 *
 * Props
 * ─────
 * pokemonId       {string}   'charizard'|'gengar'|'pikachu'|'umbreon'
 * playerLabel     {string}   "You" | "Opponent"
 * flipped         {boolean}  true for the opponent mat (rotated 180°)
 * playerState     {object}   {hp, maxHp, ep, ap, level, stats,
 *                              mat:{attackMoves,defenseMoves}, hand,
 *                              deck:{count}, discard, statusEffects, tokens}
 * selectedCardId  {string}   currently selected card id
 * onCardClick     {fn}       (card) => void
 * onMatCardClick  {fn}       (card, 'attack'|'defense') => void
 * phase           {string}   current game phase
 * isActive        {boolean}  true when it is this player's turn
 */
import { useState } from 'react'
import Card        from './Card'
import TokenBadge  from './TokenBadge'
import CardTooltip from './CardTooltip'
import Tooltip     from './Tooltip'

/* ─── Pokémon metadata ───────────────────────────────────────────── */
const POKEMON_DISPLAY = {
  charizard: { label: 'Charizard', colour: '#f97316', passive: 'Blaze',
    passiveDesc: 'When at or below ¼ HP, all Fire Type moves deal +2 damage.' },
  gengar:    { label: 'Gengar',    colour: '#a855f7', passive: 'Cursed Body',
    passiveDesc: 'When an opponent attacks Gengar, they cannot use the same attack two turns in a row.' },
  pikachu:   { label: 'Pikachu',   colour: '#eab308', passive: 'Lightning Rod',
    passiveDesc: 'Using 3 Electric moves in a row raises Sp. Atk by 4 for the 4th attack.' },
  umbreon:   { label: 'Umbreon',   colour: '#475569', passive: 'Synchronize',
    passiveDesc: "If Umbreon is inflicted with a status effect, the opponent receives the same effect unless they pay 3 EP." },
}

/* ─── Status effect details ──────────────────────────────────────── */
const STATUS_DETAILS = {
  bleed:     { emoji: '🩸', label: 'Bleed',     desc: 'Take 1 damage during upkeep (stacks up to 3).' },
  burn:      { emoji: '🔥', label: 'Burn',       desc: 'Take 1 damage during upkeep; cannot use Stat bonuses.' },
  paralysis: { emoji: '⚡', label: 'Paralysis',  desc: 'Must spend 1 extra AP to use attack or defense moves.' },
  frozen:    { emoji: '❄️', label: 'Frozen',     desc: 'Cannot receive Boost Token effects; gain 1 less EP.' },
  poison:    { emoji: '☠️', label: 'Poison',     desc: 'Take 1 damage during upkeep; cannot gain HP.' },
  confusion: { emoji: '😵', label: 'Confusion',  desc: 'Cannot use the same move twice in a row.' },
  sleep:     { emoji: '💤', label: 'Sleep',      desc: 'Attacks cannot benefit from Typing advantages.' },
}

const TOKEN_DETAILS = {
  attackBoost:   { label: 'Attack Boost',    desc: 'Next attack deals +1 damage, then discard.' },
  attackDrain:   { label: 'Attack Drain',    desc: 'Next attack deals -1 damage, then discard.' },
  defenseBoost:  { label: 'Defense Boost',   desc: 'Next defense blocks +1 damage, then discard.' },
  defenseDrain:  { label: 'Defense Drain',   desc: 'Next defense blocks -1 damage, then discard.' },
  epBoost:       { label: 'EP Boost',        desc: 'Gain +2 EP during next upkeep, then discard.' },
  epDrain:       { label: 'EP Drain',        desc: 'Gain -1 EP during next upkeep, then discard.' },
  apBoost:       { label: 'AP Boost',        desc: 'Gain +2 AP during next upkeep, then discard.' },
  apDrain:       { label: 'AP Drain',        desc: 'Gain -1 AP during next upkeep, then discard.' },
}

const STATUS_ICONS = Object.keys(STATUS_DETAILS)

/* ─── HP Bar ─────────────────────────────────────────────────────── */
function HpBar({ hp, maxHp }) {
  const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100))
  const colour = pct > 50 ? '#22c55e' : pct > 25 ? '#f59e0b' : '#ef4444'
  const tipContent = (
    <div>
      <div className="font-bold text-white mb-0.5">HP</div>
      <div style={{ color: colour }}>{hp} / {maxHp} HP</div>
      <div className="text-white/50 text-[10px] mt-1">
        Max HP = Starting HP (20) + up to 10 from level-ups (cap 30)
      </div>
    </div>
  )
  return (
    <Tooltip content={tipContent} side="top">
      <div className="w-full">
        <div className="flex justify-between text-[10px] font-bold mb-0.5">
          <span className="text-white/70">HP</span>
          <span style={{ color: colour }}>{hp} / {maxHp}</span>
        </div>
        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${pct}%`, background: colour }}
          />
        </div>
      </div>
    </Tooltip>
  )
}

/* ─── Stat row (displayed in the stats panel area) ───────────────── */
function StatRow({ label, value, max = 6 }) {
  const thresholdBonus = value <= 1 ? 0 : value <= 3 ? 1 : value <= 5 ? 2 : 4
  const tipContent = (
    <div>
      <div className="font-bold text-white mb-1">{label} — {value} / {max}</div>
      <div className="text-white/60 text-[10px] leading-snug">
        Current bonus: <span className="text-green-300 font-bold">+{thresholdBonus}</span>
        <br/>0–1: +0 · 2–3: +1 · 4–5: +2 · 6: +4
      </div>
    </div>
  )
  return (
    <Tooltip content={tipContent} side="left">
      <div className="flex items-center gap-1 cursor-default">
        <span className="text-[8px] text-white/50 w-10 shrink-0">{label}</span>
        <div className="flex gap-0.5">
          {Array.from({ length: max + 1 }).map((_, i) => (
            <div
              key={i}
              className={`w-2.5 h-2.5 rounded-sm border ${
                i <= value
                  ? 'bg-yellow-400 border-yellow-300'
                  : 'bg-white/10 border-white/20'
              }`}
            />
          ))}
        </div>
      </div>
    </Tooltip>
  )
}

/* ─── Dial component (sits on top of the EP/AP rectangle zone) ───── */
function ResourceDial({ pokemonId, type, value, max = 20, label }) {
  const dialSrc = `/assets/optimized/dials/${pokemonId}s${type === 'ep' ? 'Ep' : 'Ap'}Dial.webp`
  const colour  = type === 'ep' ? '#f59e0b' : '#06b6d4'
  const fullLabel = type === 'ep' ? 'Energy Points (EP)' : 'Ability Points (AP)'

  const tipContent = (
    <div>
      <div className="font-bold text-white mb-1">{fullLabel}: {value}</div>
      {type === 'ep' ? (
        <ul className="text-white/60 text-[10px] space-y-0.5 leading-snug">
          <li>• Place a move: costs <b>2 EP</b></li>
          <li>• Draw extra card: costs <b>3 EP</b></li>
          <li>• Refine (see top 3): costs <b>5 EP</b></li>
          <li>• Exchange: up to 5 pts/turn (EP↔AP)</li>
          <li>• Upkeep gain: <b>+3 EP</b> per turn</li>
        </ul>
      ) : (
        <ul className="text-white/60 text-[10px] space-y-0.5 leading-snug">
          <li>• Perform attacks: costs listed AP</li>
          <li>• Use defense moves: costs listed AP</li>
          <li>• Exchange: up to 5 pts/turn (EP↔AP)</li>
          <li>• Upkeep gain: <b>+2 AP</b> per turn</li>
          <li>• Placing a move grants <b>+1 AP</b></li>
        </ul>
      )}
    </div>
  )

  return (
    <Tooltip content={tipContent} side="right">
      <div className="flex flex-col items-center gap-0.5 cursor-default">
        <div
          className="relative rounded-full overflow-hidden shadow-lg border-2 border-white/20"
          style={{ width: 54, height: 54 }}
        >
          <img
            src={dialSrc}
            alt={label}
            className="w-full h-full object-cover"
          />
          {/* Value overlay */}
          <div
            className="absolute inset-0 flex items-end justify-center pb-1"
            style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.75) 40%, transparent)' }}
          >
            <span
              className="font-black text-lg leading-none drop-shadow-lg"
              style={{ color: colour }}
            >
              {value}
            </span>
          </div>
        </div>
        <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: colour }}>
          {type.toUpperCase()}
        </span>
      </div>
    </Tooltip>
  )
}

/* ─── Single mat slot — transparent overlay over the mat image zone ─ */
function MatSlot({ card, onClick, onHover, label, zoneType, slotIndex }) {
  const isEmpty = !card

  const emptyTip = (
    <div>
      <div className="font-bold text-white mb-0.5">{label}</div>
      <div className="text-white/50 text-[10px] leading-snug">
        {zoneType === 'attack'
          ? 'Place an attack or special attack move here.\nCosts 2 EP. You can hold up to 4 attack moves.'
          : 'Place a defense or special defense move here.\nCosts 2 EP. You can hold up to 2 defense moves.'}
      </div>
    </div>
  )

  if (isEmpty) {
    return (
      <Tooltip content={emptyTip} side="top">
        <div
          className="
            rounded-md border border-dashed border-white/20
            hover:border-white/50 hover:bg-white/5
            transition-all duration-150 cursor-default
          "
          style={{ width: '100%', height: '100%' }}
        />
      </Tooltip>
    )
  }

  return (
    <Card
      cardData={card}
      size="md"
      onClick={() => onClick?.(card)}
      onHover={onHover}
      className="w-full h-full"
    />
  )
}

/* ─── Deck pile ──────────────────────────────────────────────────── */
function DeckPile({ count, pokemonId }) {
  const deckTip = (
    <div>
      <div className="font-bold text-white mb-1">Deck — {count} cards remaining</div>
      <ul className="text-white/60 text-[10px] space-y-0.5 leading-snug">
        <li>• Draw 1 card at the start of each turn (Upkeep)</li>
        <li>• Draw an extra card for <b>3 EP</b></li>
        <li>• Refine: look at top 3, keep 1 for <b>5 EP</b></li>
        <li>• When empty, discard pile is reshuffled</li>
      </ul>
    </div>
  )
  return (
    <Tooltip content={deckTip} side="top">
      <div
        className="relative rounded-md overflow-hidden border border-white/20 shadow-md cursor-pointer hover:border-amber-400/60 transition-colors w-full h-full"
        title={`${count} cards in deck`}
      >
        <img
          src="/assets/optimized/itemCards/pokemonCardBack.webp"
          alt="Deck"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
          <span className="text-white font-black text-xl drop-shadow">{count}</span>
        </div>
      </div>
    </Tooltip>
  )
}

/* ─── Discard pile ───────────────────────────────────────────────── */
function DiscardPile({ cards, onHover }) {
  const top = cards[cards.length - 1] ?? null
  const discardTip = (
    <div>
      <div className="font-bold text-white mb-1">Discard Pile — {cards.length} cards</div>
      <ul className="text-white/60 text-[10px] space-y-0.5 leading-snug">
        <li>• Cards placed face-up after use or sell</li>
        <li>• Selling a hand card gives <b>1 EP + 1 AP</b></li>
        <li>• Mat cards can only be discarded (not sold)</li>
        <li>• Reshuffled when deck runs out</li>
      </ul>
    </div>
  )
  return (
    <Tooltip content={discardTip} side="top">
      <div
        className="relative rounded-md overflow-hidden border border-white/20 shadow-md w-full h-full"
        onMouseEnter={() => top && onHover?.(top)}
        onMouseLeave={() => onHover?.(null)}
      >
        {top ? (
          <img
            src={top.imagePath}
            alt={top.name}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-white/5 border border-dashed border-white/15 rounded-md">
            <span className="text-white/20 text-[9px] italic">Empty</span>
          </div>
        )}
        {cards.length > 1 && (
          <div className="absolute bottom-1 right-1 bg-black/70 text-white text-[9px] font-bold px-1 rounded">
            ×{cards.length}
          </div>
        )}
      </div>
    </Tooltip>
  )
}

/* ══════════════════════════════════════════════════════════════════
   Main PlayerMat component
   ══════════════════════════════════════════════════════════════════ */
export default function PlayerMat({
  pokemonId     = 'charizard',
  playerLabel   = 'You',
  flipped       = false,
  playerState   = {},
  selectedCardId,
  onCardClick,
  onMatCardClick,
  phase,
  isActive      = false,
}) {
  const [hoveredCard, setHoveredCard] = useState(null)

  const info = POKEMON_DISPLAY[pokemonId] ?? POKEMON_DISPLAY.charizard

  const {
    hp       = 20,
    maxHp    = 20,
    ep       = 5,
    ap       = 5,
    level    = 0,
    stats    = { attack: 0, specialAttack: 0, defense: 0, specialDefense: 0 },
    mat      = { attackMoves: [], defenseMoves: [] },
    hand     = [],
    deck     = { count: 0 },
    discard  = [],
    statusEffects = {},
    tokens   = {},
  } = playerState

  const statusObj = statusEffects instanceof Map
    ? Object.fromEntries(statusEffects)
    : (statusEffects ?? {})

  const activeStatuses = STATUS_ICONS.filter(s => statusObj[s] > 0)

  // Always render exactly 4 attack slots + 2 defense slots
  const attackSlots  = Array.from({ length: 4 }, (_, i) => mat.attackMoves?.[i]  ?? null)
  const defenseSlots = Array.from({ length: 2 }, (_, i) => mat.defenseMoves?.[i] ?? null)

  const matImage = `/assets/optimized/mats/${pokemonId}sMat.webp`

  // Passive tooltip
  const passiveTip = (
    <div>
      <div className="font-bold text-white mb-1">{info.passive} (Passive)</div>
      <div className="text-white/60 text-[10px] leading-snug">{info.passiveDesc}</div>
    </div>
  )

  // Level tooltip
  const levelTip = (
    <div>
      <div className="font-bold text-white mb-1">Level {level} / 8</div>
      <ul className="text-white/60 text-[10px] space-y-0.5 leading-snug">
        <li>• Cost to level: spend EP + 5 AP</li>
        <li>• Level up heals <b>3 HP</b></li>
        <li>• Lvl 1–4: gain <b>2 stat pts</b> per level</li>
        <li>• Lvl 5–8: gain <b>1 stat pt</b> per level</li>
        <li>• Max total stat pts: 12 · Each stat cap: 6</li>
      </ul>
    </div>
  )

  return (
    <>
      <CardTooltip card={hoveredCard} />

      {/*
       * Outer wrapper — full width, keeps mat aspect ratio (16:9).
       * The mat image IS the background; all zones overlay it.
       */}
      <div
        className={`
          relative w-full select-none
          ${isActive ? 'ring-2 ring-offset-1 ring-offset-transparent' : ''}
          ${flipped  ? 'rotate-180' : ''}
        `}
        style={{
          '--tw-ring-color': info.colour,
          // Keep 16:9 aspect ratio
          aspectRatio: '16 / 9',
          maxHeight: '100%',
        }}
      >
        {/* ── Mat image — full background ── */}
        <img
          src={matImage}
          alt={`${info.label} mat`}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          draggable={false}
        />

        {/* Active-turn glow overlay */}
        {isActive && (
          <div
            className="absolute inset-0 pointer-events-none rounded"
            style={{ boxShadow: `inset 0 0 0 3px ${info.colour}`, opacity: 0.6 }}
          />
        )}

        {/* ══════════════════════════════════════════════
            ATTACK CARD SLOTS  (top row: 4 slots)
            Positioned to match the mat's printed zones.
            Left edges at ~16%, 31%, 47%, 63% of mat width.
            Top at ~6%, height ~44% of mat height.
            Each slot width ~14%, gap between ~0.5%
            ══════════════════════════════════════════════ */}
        {attackSlots.map((card, i) => {
          // Attack slots spread across center of mat, avoiding passive box (left ~16%) and stats panel (right ~11%)
          const leftPcts  = [16.5, 30.5, 44.5, 58.5]
          const slotWidthPct  = 13
          const slotHeightPct = 44
          return (
            <div
              key={i}
              className="absolute"
              style={{
                left:   `${leftPcts[i]}%`,
                top:    '5%',
                width:  `${slotWidthPct}%`,
                height: `${slotHeightPct}%`,
              }}
            >
              <MatSlot
                card={card}
                label={`Attack Card ${i + 1}`}
                zoneType="attack"
                slotIndex={i}
                onClick={(c) => onMatCardClick?.(c, 'attack')}
                onHover={setHoveredCard}
              />
            </div>
          )
        })}

        {/* ══════════════════════════════════════════════
            DEFENSE CARD SLOTS  (bottom row: 2 slots)
            Left at ~31% and ~45%.  Top ~52%, height ~43%.
            ══════════════════════════════════════════════ */}
        {defenseSlots.map((card, i) => {
          const leftPcts = [30.5, 44.5]
          return (
            <div
              key={i}
              className="absolute"
              style={{
                left:   `${leftPcts[i]}%`,
                top:    '53%',
                width:  '13%',
                height: '43%',
              }}
            >
              <MatSlot
                card={card}
                label={`Defense Card ${i + 1}`}
                zoneType="defense"
                slotIndex={i}
                onClick={(c) => onMatCardClick?.(c, 'defense')}
                onHover={setHoveredCard}
              />
            </div>
          )
        })}

        {/* ══════════════════════════════════════════════
            DECK slot  (~63% left, bottom row)
            ══════════════════════════════════════════════ */}
        <div
          className="absolute"
          style={{ left: '59%', top: '53%', width: '13%', height: '43%' }}
        >
          <DeckPile count={deck.count} pokemonId={pokemonId} />
        </div>

        {/* ══════════════════════════════════════════════
            DISCARD PILE  (~78% left, bottom row)
            ══════════════════════════════════════════════ */}
        <div
          className="absolute"
          style={{ left: '73%', top: '53%', width: '13%', height: '43%' }}
        >
          <DiscardPile cards={discard} onHover={setHoveredCard} />
        </div>

        {/* ══════════════════════════════════════════════
            EP / AP DIALS  — sit on top of the bottom-left
            "Energy Points & Ability Points" rectangle zone
            ══════════════════════════════════════════════ */}
        <div
          className="absolute flex items-center justify-center gap-4"
          style={{ left: '1%', top: '52%', width: '28%', height: '46%' }}
        >
          <ResourceDial pokemonId={pokemonId} type="ep" value={ep} max={20} label="EP" />
          <ResourceDial pokemonId={pokemonId} type="ap" value={ap} max={20} label="AP" />
        </div>

        {/* ══════════════════════════════════════════════
            STATS PANEL overlay — right panel of mat
            Shows current stat allocations (0-6 each)
            ══════════════════════════════════════════════ */}
        <div
          className="absolute flex flex-col justify-center gap-1 px-1"
          style={{ right: '0.5%', top: '8%', width: '15%', height: '82%' }}
        >
          <StatRow label="Attack"  value={stats.attack         ?? 0} />
          <StatRow label="Sp Atk"  value={stats.specialAttack  ?? 0} />
          <StatRow label="Defense" value={stats.defense        ?? 0} />
          <StatRow label="Sp Def"  value={stats.specialDefense ?? 0} />

          <Tooltip content={levelTip} side="left">
            <div className="flex items-center gap-1 cursor-default mt-1">
              <span className="text-[8px] text-white/50 w-10 shrink-0">Level</span>
              <div className="flex flex-wrap gap-0.5">
                {Array.from({ length: 9 }).map((_, i) => (
                  <div
                    key={i}
                    className={`w-2.5 h-2.5 rounded-sm border ${
                      i <= level
                        ? 'bg-cyan-400 border-cyan-300'
                        : 'bg-white/10 border-white/20'
                    }`}
                  />
                ))}
              </div>
            </div>
          </Tooltip>

          {/* HP bar in stats panel */}
          <div className="mt-1">
            <HpBar hp={hp} maxHp={maxHp} />
          </div>

          {/* Player label */}
          <div
            className="text-[9px] font-bold uppercase tracking-widest px-1 py-0.5 rounded text-center mt-0.5"
            style={{ background: info.colour + '30', color: info.colour }}
          >
            {playerLabel}{isActive && <span className="ml-1 animate-pulse">●</span>}
          </div>
        </div>

        {/* ══════════════════════════════════════════════
            STATUS EFFECTS + BOOST/DRAIN TOKENS
            Shown as a row along the top of the EP/AP area
            (just above the bottom-left rectangle)
            ══════════════════════════════════════════════ */}
        {(activeStatuses.length > 0 || Object.keys(tokens).some(t => tokens[t] > 0)) && (
          <div
            className="absolute flex flex-wrap items-center gap-1 px-1"
            style={{ left: '1%', top: '45%', width: '28%' }}
          >
            {/* Status effects */}
            {activeStatuses.map(s => {
              const info = STATUS_DETAILS[s]
              const tip = (
                <div>
                  <div className="font-bold text-white mb-0.5">{info.emoji} {info.label} ×{statusObj[s]}</div>
                  <div className="text-white/60 text-[10px] leading-snug">{info.desc}</div>
                </div>
              )
              return (
                <Tooltip key={s} content={tip} side="bottom">
                  <TokenBadge tokenId={s} size={22} count={statusObj[s]} />
                </Tooltip>
              )
            })}

            {/* Boost/drain tokens */}
            {Object.entries(tokens)
              .filter(([, count]) => count > 0)
              .map(([tokenId, count]) => {
                const td = TOKEN_DETAILS[tokenId]
                const tip = td ? (
                  <div>
                    <div className="font-bold text-white mb-0.5">{td.label} ×{count}</div>
                    <div className="text-white/60 text-[10px] leading-snug">{td.desc}</div>
                  </div>
                ) : tokenId
                return (
                  <Tooltip key={tokenId} content={tip} side="bottom">
                    <TokenBadge tokenId={tokenId} size={24} count={count} />
                  </Tooltip>
                )
              })
            }
          </div>
        )}

        {/* ══════════════════════════════════════════════
            HAND — displayed below the mat as a separate row
            (outside the mat aspect-ratio box, in a strip below)
            ══════════════════════════════════════════════ */}
        {/* Hand is rendered OUTSIDE the aspect-ratio box — see wrapper below */}
      </div>

      {/* ── HAND row — below the mat, full width ── */}
      <div
        className={`flex items-center gap-1 px-2 py-1.5 bg-black/40 backdrop-blur-sm ${flipped ? 'rotate-180' : ''}`}
        style={{ minHeight: 90 }}
      >
        <span className="text-[9px] font-bold text-white/40 uppercase tracking-widest mr-1 shrink-0">
          Hand ({hand.length}/5)
        </span>

        <div className="flex gap-1.5 overflow-x-auto custom-scrollbar flex-1">
          {hand.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-white/20 text-xs italic py-2">
              Empty hand
            </div>
          ) : (
            hand.map((card, i) => (
              <Card
                key={card?.id ?? i}
                cardData={card}
                size="md"
                selected={selectedCardId && card?.id === selectedCardId}
                onClick={onCardClick}
                onHover={setHoveredCard}
              />
            ))
          )}

          {/* Empty slot placeholders */}
          {hand.length < 5 && Array.from({ length: 5 - hand.length }).map((_, i) => (
            <Tooltip
              key={`empty-${i}`}
              content={
                <div>
                  <div className="font-bold text-white mb-0.5">Empty Hand Slot</div>
                  <div className="text-white/50 text-[10px]">Max hand size is 5 cards. Draw during Upkeep or pay 3 EP.</div>
                </div>
              }
              side="top"
            >
              <div
                className="flex-shrink-0 rounded-md border border-dashed border-white/10 bg-white/3 hover:border-white/25 transition-colors"
                style={{ width: 76, height: 106 }}
              />
            </Tooltip>
          ))}
        </div>
      </div>
    </>
  )
}
