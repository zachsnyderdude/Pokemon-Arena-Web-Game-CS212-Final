/**
 * PlayerMat.jsx
 *
 * Draws one player's mat. The mat artwork is shown COMPLETELY (never cropped)
 * and every game piece is positioned on top of the zone that is printed on the
 * artwork itself:
 *
 *   • attack cards   → the four "Attack Card" outlines
 *   • defense cards  → the two "Defense Card" outlines
 *   • deck / discard → the "Deck" and "Discard Pile" outlines
 *   • EP / AP dials  → sitting on the rectangular "Energy Points & Ability
 *                      Points" box (no circle, like dials resting on a table)
 *   • stat / level   → a ring marker sits on the printed number for the
 *                      current value in the Stats panel
 *
 * There is no visible overlay: empty zones are fully transparent. They only
 * carry hover info tips (and a soft highlight when a card can be placed there).
 *
 * All coordinates are in the artwork's own 1536 × 864 space and are converted
 * to percentages, so everything scales with the mat. All four mats share the
 * same template, so one set of coordinates works for every Pokémon.
 *
 * Props
 * ─────
 * pokemonId       'charizard' | 'gengar' | 'pikachu' | 'umbreon'
 * playerLabel     "You" | "Opponent"
 * flipped         true for the opponent mat (turned 180° to face the player)
 * playerState     { hp, maxHp, ep, ap, level, stats, mat:{attackMoves,defenseMoves},
 *                   discard, deckCount, statusEffects, tokens }
 * isActive        true while it is this player's turn
 * canDraw         true when clicking the deck would draw a card right now
 * onDeckClick     () => void
 * placeZone       'attack' | 'defense' | null — zone the dragged hand card may go to (highlights slots)
 * onSlotDrop      (zone, index) => void — a card was dropped on an empty slot
 * onCardClick     (card) => void — any card on the mat / discard top was clicked (opens overlay)
 * canDragMat      true when cards already on the mat may be picked up
 * onMatDragStart  (card, zone, index) => void;  onMatDragEnd () => void
 * onDiscardDrop   () => void — a card was dropped on the discard pile
 * discardActive   true while a mat card is being dragged (highlights the discard pile)
 * onCardContext   (card, zone, event) => void — right click on a mat card
 * glowIds         { [cardId]: 'red' | 'blue' } — attack / defense highlight
 * onHover         (card|null, rect) => void — drives the enlarged hover preview
 * controls        (player's mat only) Level Up + Stat Points + "+" + Undo buttons shown to the right:
 *                 { levelUp: {ok, reason}, onLevelUp, addStat: (key) => {ok, reason}, onAddStat, undoLabel, onUndo }
 */
import Card         from './Card'
import TokenBadge   from './TokenBadge'
import Tooltip      from './Tooltip'
import ResourceDial from './ResourceDial'
import { STATUS_DETAILS, TOKEN_DETAILS, STAT_INFO, thresholdBonus, THRESHOLD_TEXT } from '../data/rulesText'
import { BONUS_COLOUR } from '../data/combatBonuses'

/* Width of the Level Up / Stat Points / "+" column that sits to the RIGHT of the
 * player's mat. App.jsx reserves the same width next to the mat. */
/* The Sell Cards / Use Item slots hang off the LEFT edge of the player's mat, so the mat
 * is drawn 1.17× narrower than the space to leave room for them (each slot is the same
 * size as a mat card slot: 219 × 313 of 1536 × 864). */
// two columns of slots hang off the left edge: Held Item (outer) and Use Item / Sell Cards (inner)
export const SLOT_RESERVE = 1.34
export const MAT_WIDTH_WITH_SLOTS = `min(calc(100cqw / ${SLOT_RESERVE}), calc(100cqh * 16 / 9))`

export const CONTROLS_W = 'clamp(5.5rem, 8vw, 8.5rem)'

/* ─── Mat geometry (artwork pixels) ───────────────────────────────── */
const MAT_W = 1536
const MAT_H = 864

const box = ([x, y, w, h]) => ({
  position: 'absolute',
  left:   `${(x / MAT_W) * 100}%`,
  top:    `${(y / MAT_H) * 100}%`,
  width:  `${(w / MAT_W) * 100}%`,
  height: `${(h / MAT_H) * 100}%`,
})

const ZONES = {
  attack:  [[268, 192, 219, 313], [540, 192, 218, 313], [783, 192, 219, 313], [1053, 192, 219, 313]],
  defense: [[538, 528, 220, 313], [783, 528, 220, 313]],
  deck:    [1053, 528, 219, 313],
  discard: [1288, 528, 219, 313],
  points:  [68, 528, 419, 280],   // "Energy Points & Ability Points" rectangle
  // The two dials (bigger than the rectangle, stretched to the left, left one higher). Squares, mat pixels:
  epDial:  [12, 530, 258, 258],
  apDial:  [274, 578, 258, 258],
  passive: [22, 32, 218, 447],
  type:    [1040, 15, 245, 105],
  hp:      [545, 136, 446, 36],   // free strip between the title and the attack row
  tokens:  [272, 28, 256, 150],   // free area left of the title
  levels:  [1310, 365, 205, 150],
}

/* Printed number positions inside the Stats panel */
const STAT_ROWS = [
  { key: 'attack',         label: 'Attack',  y: 125, info: STAT_INFO.attack },
  { key: 'specialAttack',  label: 'Sp Atk',  y: 198, info: STAT_INFO.specialAttack },
  { key: 'defense',        label: 'Defense', y: 271, info: STAT_INFO.defense },
  { key: 'specialDefense', label: 'Sp Def',  y: 344, info: STAT_INFO.specialDefense },
]
const statX  = (v) => 1324 + 30 * v
const levelXY = (l) => (l <= 4 ? { x: 1336 + 39 * l, y: 430 } : { x: 1355 + 39 * (l - 5), y: 481 })

/* ─── Pokémon metadata (text copied from the rulebook) ─────────────── */
const POKEMON_DISPLAY = {
  charizard: {
    label: 'Charizard', colour: '#f97316', typing: 'Fire / Flying',
    deckTypes: 'Fire, Flying, Dragon',
    passive: 'Blaze',
    passiveDesc: 'When at or below 1/4 of Charizard\u2019s health, all Fire Type moves used deal an extra 2 damage.',
  },
  gengar: {
    label: 'Gengar', colour: '#a855f7', typing: 'Ghost / Poison',
    deckTypes: 'Ghost, Poison, Dark',
    passive: 'Cursed Body',
    passiveDesc: 'When an opponent attacks Gengar, they cannot use the same attack move two turns in a row.',
  },
  pikachu: {
    label: 'Pikachu', colour: '#eab308', typing: 'Electric',
    deckTypes: 'Electric, Steel, Fairy, Psychic',
    passive: 'Lightning Rod',
    passiveDesc: 'When Pikachu uses 3 Electric Type moves in a row, its Special Attack increases by 4 points for its 4th attack.',
  },
  umbreon: {
    label: 'Umbreon', colour: '#94a3b8', typing: 'Dark',
    deckTypes: 'Dark',
    passive: 'Synchronize',
    passiveDesc: 'If Umbreon is inflicted with a status effect, the opponent who inflicted it receives the same effect unless they pay 3 EP.',
  },
}

const STATUS_IDS = Object.keys(STATUS_DETAILS)

/* Small helper: title + body text inside a tooltip */
function Tip({ title, children, colour }) {
  return (
    <div>
      <div className="font-bold mb-0.5" style={{ color: colour ?? '#fff' }}>{title}</div>
      <div className="text-white/60 text-[10px] leading-snug">{children}</div>
    </div>
  )
}

/* ─── Ring that sits on a printed number in the Stats panel ───────── */
function Marker({ x, y, d, colour }) {
  return (
    <div
      className="pointer-events-none"
      style={{
        position: 'absolute',
        left: `${(x / MAT_W) * 100}%`,
        top:  `${(y / MAT_H) * 100}%`,
        width: `${(d / MAT_W) * 100}%`,
        aspectRatio: '1 / 1',
        transform: 'translate(-50%, -50%)',
        borderRadius: '50%',
        border: `0.28cqw solid ${colour}`,
        background: 'rgba(255,255,255,0.18)',
        boxShadow: `0 0 0.9cqw ${colour}`,
        transition: 'left 0.3s, top 0.3s',
      }}
    />
  )
}

/* ─── HP strip (the mat has no printed HP spot, so it gets a slim strip) ─ */
function HpStrip({ hp, startingHp, maxHp, colour, label }) {
  // Shown out of the STARTING HP (20): 20/20 is a full bar; healing past 20
  // (up to the cap of 30) keeps the bar full and just raises the first number.
  const pct = Math.max(0, Math.min(100, (hp / startingHp) * 100))
  const bar = pct > 50 ? '#22c55e' : pct > 25 ? '#f59e0b' : '#ef4444'
  const tip = (
    <div>
      <div className="font-bold text-white mb-0.5">HP: {hp} / {startingHp}</div>
      <ul className="text-white/60 text-[10px] space-y-0.5 leading-snug">
        <li>• Starting HP is {startingHp}</li>
        <li>• Max HP is Starting HP + 10 (default cap of {maxHp}), so it can read e.g. {startingHp + 5}/{startingHp}</li>
        <li>• Level up heals 3 HP (cannot exceed the cap)</li>
        <li>• Reduce the opponent to 0 HP to win</li>
      </ul>
    </div>
  )
  return (
    <Tooltip content={tip} side="bottom">
      <div
        style={{
          ...box(ZONES.hp),
          display: 'flex', alignItems: 'center', gap: '1cqw', padding: '0 1.2cqw',
          borderRadius: 999, background: 'rgba(0,0,0,0.65)', border: `1px solid ${colour}`,
          fontSize: '1.3cqw', fontWeight: 800, color: '#fff', cursor: 'default',
        }}
      >
        <span style={{ color: colour, letterSpacing: '0.08em' }}>{label.toUpperCase()}</span>
        <div style={{ flex: 1, height: '45%', borderRadius: 999, background: 'rgba(255,255,255,0.15)', overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: bar, transition: 'width 0.5s' }} />
        </div>
        <span style={{ color: bar }}>HP {hp}/{startingHp}</span>
      </div>
    </Tooltip>
  )
}

const PLUS_SIZE = 'clamp(1.6rem, 3.4cqw, 2.6rem)'   // the "+" buttons
const FRAME_PAD = '0.4rem'                           // padding of the frames behind the buttons

/* ─── "+" button in line with a stat tracker row (outside the mat) ──── */
function StatPlusButton({ row, value, state, onClick }) {
  const ok = state.ok
  return (
    <Tooltip
      side="right"
      maxW={240}
      content={
        <Tip title={`Add a point to ${row.label}`}>
          {ok
            ? `Spends 1 Stat Point: ${row.label} ${value} → ${value + 1} (bonus +${thresholdBonus(value)} → +${thresholdBonus(value + 1)}).`
            : state.reason}
        </Tip>
      }
    >
      <button
        type="button"
        aria-disabled={!ok}
        onClick={onClick}
        className="select-none"
        style={{
          position: 'absolute',
          left: 'calc(100% + 0.8cqw)',
          top: `${(row.y / MAT_H) * 100}%`,
          transform: 'translateY(-50%)',
          width: PLUS_SIZE,
          height: PLUS_SIZE,
          borderRadius: '50%',
          color: ok ? '#1a1300' : 'rgba(255,255,255,0.35)',
          background: ok ? '#facc15' : 'rgba(0,0,0,0.55)',
          border: `2px solid ${ok ? '#fde68a' : 'rgba(255,255,255,0.2)'}`,
          boxShadow: ok ? '0 0 10px #facc15' : 'none',
          cursor: ok ? 'pointer' : 'not-allowed',
        }}
      >
        {/* the plus is drawn (two bars), so it sits exactly in the middle of the circle */}
        <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', width: '52%', height: '0.2rem', background: 'currentColor', borderRadius: '0.1rem', transform: 'translate(-50%, -50%)' }} />
        <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', width: '0.2rem', height: '52%', background: 'currentColor', borderRadius: '0.1rem', transform: 'translate(-50%, -50%)' }} />
        <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>+</span>
      </button>
    </Tooltip>
  )
}

/* ─── Level Up button + Stat Points counter (outside the mat) ──────── */
function LevelUpBox({ level, statPoints, state, onClick, refine, onRefine }) {
  const ok = state.ok
  return (
    <>
      <Tooltip
        side="right"
        maxW={260}
        content={
          <Tip title={level >= 8 ? 'Max level reached' : `Level Up to ${level + 1}`}>
            {ok
              ? `Costs ${state.cost?.ep ?? 5} EP and ${state.cost?.ap ?? 5} AP. Heals 3 HP and gives you stat points to spend with the + buttons.`
              : state.reason}
          </Tip>
        }
      >
        <button
          type="button"
          aria-disabled={!ok}
          onClick={onClick}
          className="font-black leading-tight text-center select-none"
          style={{
            padding: '0.45rem 0.3rem',
            borderRadius: '0.6rem',
            fontSize: 'clamp(0.7rem, 1.5cqw, 1rem)',
            color: ok ? '#04222a' : 'rgba(255,255,255,0.4)',
            background: ok ? 'linear-gradient(#67e8f9,#22d3ee)' : 'rgba(0,0,0,0.55)',
            border: `2px solid ${ok ? '#a5f3fc' : 'rgba(255,255,255,0.2)'}`,
            boxShadow: ok ? '0 0 12px #22d3ee' : 'none',
            cursor: ok ? 'pointer' : 'not-allowed',
          }}
        >
          Level Up
          <div style={{ fontSize: '0.62em', fontWeight: 700, opacity: 0.8 }}>{state.cost?.ep ?? 5} EP + {state.cost?.ap ?? 5} AP</div>
        </button>
      </Tooltip>

      <Tooltip
        side="right"
        maxW={240}
        content={
          <Tip title={`Stat Points: ${statPoints}`}>
            Each level up gives stat points (levels 1–4: 2, levels 5–8: 1). Spend one with a + button to raise a
            stat. 12 total points at max level; each stat caps at 6.
          </Tip>
        }
      >
        <div
          className="font-black text-center"
          style={{
            padding: '0.3rem 0.2rem',
            borderRadius: '0.5rem',
            fontSize: 'clamp(0.65rem, 1.35cqw, 0.9rem)',
            color: statPoints > 0 ? '#fde68a' : 'rgba(255,255,255,0.6)',
            background: 'rgba(0,0,0,0.65)',
            border: `1px solid ${statPoints > 0 ? '#facc15' : 'rgba(255,255,255,0.2)'}`,
          }}
        >
          Stat Points: {statPoints}
        </div>
      </Tooltip>

      {refine && (
        <Tooltip
          side="right"
          maxW={260}
          content={
            <Tip title="Refine">
              {refine.ok
                ? 'Costs 5 EP. Look at the top 3 cards of your deck, keep 1 in your hand and put the other 2 on the bottom of the deck.'
                : refine.reason}
            </Tip>
          }
        >
          <button
            type="button"
            aria-disabled={!refine.ok}
            onClick={onRefine}
            data-refine-button
            className="font-black leading-tight text-center select-none"
            style={{
              padding: '0.45rem 0.3rem',
              borderRadius: '0.6rem',
              fontSize: 'clamp(0.7rem, 1.5cqw, 1rem)',
              color: refine.ok ? '#04222a' : 'rgba(255,255,255,0.4)',
              background: refine.ok ? 'linear-gradient(#67e8f9,#22d3ee)' : 'rgba(0,0,0,0.55)',
              border: `2px solid ${refine.ok ? '#a5f3fc' : 'rgba(255,255,255,0.2)'}`,
              boxShadow: refine.ok ? '0 0 12px #22d3ee' : 'none',
              cursor: refine.ok ? 'pointer' : 'not-allowed',
            }}
          >
            Refine
            <div style={{ fontSize: '0.62em', fontWeight: 700, opacity: 0.8 }}>{refine.cost?.ep ?? 5} EP</div>
          </button>
        </Tooltip>
      )}
    </>
  )
}

/* ─── Frames that group the loose buttons / slots around the mat ──────────
 * A bordered, see-through panel behind them, less transparent than the slots on top of it
 * (so the slots and the mat behind stay visible). Same look for all three groups. */
const FRAME_STYLE = {
  position: 'absolute',
  background: 'rgba(8,14,30,0.34)',
  border: '0.3cqw solid rgba(250,204,21,0.75)',
  borderRadius: '1.2cqw',
  boxShadow: '0 0 1.2cqw rgba(250,204,21,0.25)',
  pointerEvents: 'none',
}

/* ─── Sell Cards / Use Item slot: outside the mat, left edge, card-slot sized ─── */
const SIDE_SLOT_W = (219 / 1536) * 100   // % of mat width — same as a printed card slot
const SIDE_SLOT_H = (313 / 864) * 100    // % of mat height
const SLOT_FRAME_X = 1.1                 // frame padding around the slots (% of mat width)
const SLOT_FRAME_Y = 1.8                 // (% of mat height)
function SideSlot({
  top, col = 0, side = 'left', title, hint, icon, tip, active, onDropCard,
  card = null, badge = null, canDrag = false, onCardClick, onCardHover, onCardDragStart, onCardDragEnd,
}) {
  const left = side === 'right' ? 100 + 2.4 : -((SIDE_SLOT_W + 2.4) * (col + 1))
  return (
    <Tooltip content={card ? null : tip} side="right" maxW={260}>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); onDropCard?.() }}
        className={active ? 'animate-pulse' : ''}
        style={{
          position: 'absolute',
          left: `${left}%`,
          top: `${top}%`,
          width: `${SIDE_SLOT_W}%`,
          height: `${SIDE_SLOT_H}%`,
          borderRadius: '8%',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4%',
          textAlign: 'center',
          color: '#fff',
          background: active ? 'rgba(250,204,21,0.18)' : (card ? 'transparent' : 'rgba(0,0,0,0.5)'),
          border: card ? 'none' : `0.3cqw dashed ${active ? '#facc15' : 'rgba(255,255,255,0.65)'}`,
          boxShadow: active ? '0 0 1.4cqw #facc15' : 'none',
          cursor: 'default',
        }}
      >
        {card ? (
          <>
            {/* the Held item sits here, face up, while it is in use */}
            <Card
              cardData={card}
              size="fill"
              draggable={canDrag}
              onClick={onCardClick}
              onHover={onCardHover}
              onDragStart={onCardDragStart}
              onDragEnd={onCardDragEnd}
            />
            {badge && (
              <div
                className="absolute left-1/2 -translate-x-1/2 rounded-full bg-black/80 border border-yellow-300/70 text-yellow-200 font-black pointer-events-none"
                style={{ bottom: '-4%', fontSize: '1.3cqw', padding: '0.2cqw 1cqw', whiteSpace: 'nowrap' }}
              >
                {badge}
              </div>
            )}
          </>
        ) : (
          <>
            {icon && <div style={{ fontSize: '3cqw', lineHeight: 1 }}>{icon}</div>}
            <div style={{ fontSize: '1.7cqw', fontWeight: 900, lineHeight: 1.1 }}>{title}</div>
            <div style={{ fontSize: '1.1cqw', opacity: 0.7, lineHeight: 1.15, padding: '0 6%' }}>{hint}</div>
          </>
        )}
      </div>
    </Tooltip>
  )
}

/* ─── Undo button: same column as Level Up, pinned to the bottom ──── */
function UndoBox({ label, onClick }) {
  const ok = !!label
  return (
    <Tooltip
      side="right"
      maxW={240}
      content={
        <Tip title="Undo">
          {ok
            ? `Takes back: ${label}. Undo can't go back a phase or undo a chosen attack / defense.`
            : 'Nothing to undo. Undo covers placing, moving or discarding a mat card, levelling up and spending Stat Points.'}
        </Tip>
      }
    >
      <button
        type="button"
        aria-disabled={!ok}
        onClick={onClick}
        className="font-black leading-tight text-left select-none"
        style={{
          width: '100%',
          padding: '0.45rem 0.6rem',
          borderRadius: '0.6rem',
          fontSize: 'clamp(0.7rem, 1.5cqw, 1rem)',
          color: ok ? '#03202e' : 'rgba(255,255,255,0.4)',
          background: ok ? 'linear-gradient(#7dd3fc,#38bdf8)' : 'rgba(0,0,0,0.55)',
          border: `2px solid ${ok ? '#bae6fd' : 'rgba(255,255,255,0.2)'}`,
          boxShadow: ok ? '0 0 10px #38bdf8' : 'none',
          cursor: ok ? 'pointer' : 'not-allowed',
        }}
      >
        Undo
        {ok && <div style={{ fontSize: '0.62em', fontWeight: 700, opacity: 0.8 }} className="truncate">{label}</div>}
      </button>
    </Tooltip>
  )
}

/* ─── One card slot (attack or defense) ───────────────────────────── */
function MatSlot({
  rect, card, zone, index, canPlace, onCardClick, onDropCard,
  canDrag, onCardDragStart, onCardDragEnd, onContext, glow, onHover, bonus,
}) {
  const style = box(rect)

  if (card) {
    return (
      <div style={style}>
        <Card
          cardData={card}
          size="fill"
          onClick={onCardClick}
          onHover={onHover}
          draggable={canDrag}
          onDragStart={() => onCardDragStart?.(card, zone, index)}
          onDragEnd={onCardDragEnd}
          onContextMenu={onContext ? (c, e) => onContext(c, zone, e) : undefined}
          glow={glow}
          bonus={bonus}
        />
      </div>
    )
  }

  const name = zone === 'attack' ? `Attack Card ${index + 1}` : `Defense Card ${index + 1}`
  const tip = (
    <Tip title={name}>
      {zone === 'attack'
        ? 'Place an Attack or Special Attack move here. A mat holds up to 4 attack moves. Placing a move costs 2 EP and grants 1 AP (1 new move per turn).'
        : 'Place a Defense or Special Defense move here. A mat holds up to 2 defense moves. Placing a move costs 2 EP and grants 1 AP (1 new move per turn).'}
    </Tip>
  )

  return (
    <Tooltip content={tip} side="top">
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); onDropCard?.() }}
        className={canPlace ? 'animate-pulse' : ''}
        style={{
          ...style,
          borderRadius: '8%',
          boxShadow: canPlace ? 'inset 0 0 0 0.3cqw rgba(255,255,255,0.8)' : 'none',
          background: canPlace ? 'rgba(255,255,255,0.12)' : 'transparent',
        }}
      />
    </Tooltip>
  )
}

/* ─── Deck (draw pile) ────────────────────────────────────────────── */
function DeckPile({ count, canDraw, onClick }) {
  const tip = (
    <div>
      <div className="font-bold text-white mb-1">Deck: {count} cards</div>
      <ul className="text-white/60 text-[10px] space-y-0.5 leading-snug">
        <li>• Draw 1 card during your Upkeep</li>
        <li>• Draw an extra card for <b>3 EP</b> (Main Phase)</li>
        <li>• Refine: look at the top 3, keep 1, put the other 2 on the bottom (<b>5 EP</b>)</li>
        <li>• When empty, the discard pile is reshuffled into a new deck</li>
        {canDraw && <li className="text-yellow-300 font-bold">Click to draw a card now</li>}
      </ul>
    </div>
  )
  return (
    <Tooltip content={tip} side="top">
      <div
        onClick={canDraw ? onClick : undefined}
        className={canDraw ? 'cursor-pointer' : ''}
        style={{ ...box(ZONES.deck), borderRadius: '8%', boxShadow: canDraw ? '0 0 0 0.35cqw #facc15, 0 0 1.5cqw #facc15' : 'none' }}
      >
        {count > 0 && [2, 1, 0].map(layer => (
          <img
            key={layer}
            src="/assets/optimized/itemCards/pokemonCardBack.webp"
            alt={layer === 0 ? 'Deck' : ''}
            draggable={false}
            className="absolute inset-0 w-full h-full object-contain pointer-events-none"
            style={{
              transform: `translate(${layer * 0.25}cqw, ${layer * -0.25}cqw)`,
              filter: 'drop-shadow(0 3px 4px rgba(0,0,0,0.5))',
            }}
          />
        ))}
        {count > 0 && (
          <div
            className="absolute left-1/2 bottom-[6%] -translate-x-1/2 rounded-full bg-black/75 text-white font-black px-[6%] leading-tight pointer-events-none"
            style={{ fontSize: '2.2cqw' }}
          >
            {count}
          </div>
        )}
      </div>
    </Tooltip>
  )
}

/* ─── Discard pile ────────────────────────────────────────────────── */
function DiscardPile({ cards, onCardClick, onDropCard, dropActive, onHover, onContext }) {
  const top = cards[cards.length - 1] ?? null
  const tip = (
    <div>
      <div className="font-bold text-white mb-1">Discard Pile: {cards.length} cards</div>
      <ul className="text-white/60 text-[10px] space-y-0.5 leading-snug">
        <li>• Discarded and sold cards go here face up</li>
        <li>• A card in hand can be sold for <b>1 EP and 1 AP</b></li>
        <li>• Cards on the mat cannot be sold, only discarded</li>
        <li>• Reshuffled into the deck when the deck runs out</li>
      </ul>
    </div>
  )
  return (
    <Tooltip content={tip} side="top">
      <div
        style={{
          ...box(ZONES.discard),
          cursor: top ? 'pointer' : 'default',
          borderRadius: '8%',
          boxShadow: dropActive ? '0 0 0 0.35cqw #facc15, 0 0 1.5cqw #facc15' : 'none',
        }}
        onClick={() => top && onCardClick?.(top)}
        onContextMenu={(e) => { e.preventDefault(); onContext?.(e) }}
        onMouseEnter={(e) => top && onHover?.(top, e.currentTarget.getBoundingClientRect())}
        onMouseLeave={() => onHover?.(null)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); onDropCard?.() }}
      >
        {top && (
          <img
            src={top.imagePath}
            alt={top.name}
            draggable={false}
            className="absolute inset-0 w-full h-full object-contain"
            style={{ filter: 'drop-shadow(0 3px 4px rgba(0,0,0,0.5))' }}
          />
        )}
        {cards.length > 1 && (
          <div
            className="absolute right-[4%] bottom-[4%] rounded bg-black/75 text-white font-bold px-[5%] leading-tight pointer-events-none"
            style={{ fontSize: '1.6cqw' }}
          >
            ×{cards.length}
          </div>
        )}
      </div>
    </Tooltip>
  )
}

/* ══════════════════════════════════════════════════════════════════
   Main component
   ══════════════════════════════════════════════════════════════════ */
export default function PlayerMat({
  pokemonId   = 'charizard',
  playerLabel = 'You',
  flipped     = false,
  playerState = {},
  isActive    = false,
  canDraw     = false,
  onDeckClick,
  placeZone   = null,
  onSlotDrop,
  onCardClick,
  canDragMat   = false,
  onMatDragStart,
  onMatDragEnd,
  onDiscardDrop,
  discardActive = false,
  onCardContext,
  glowIds      = {},
  controls     = null,
  onHover,
  slotsReserve = false,
  sideSlots    = null,
  onDiscardContext,
  cardInfo     = null,
}) {
  const info = POKEMON_DISPLAY[pokemonId] ?? POKEMON_DISPLAY.charizard

  const {
    hp = 20, startingHp = 20, maxHp = 30, ep = 5, ap = 5, level = 0, statPoints = 0,
    blazeActive = false, blazeThreshold = 5, heldItem = null,
    stats = {}, mat = {}, discard = [], deckCount = 0,
    statusEffects = {}, tokens = {},
  } = playerState
  const blazeOn = blazeActive

  const statusObj = statusEffects instanceof Map
    ? Object.fromEntries(statusEffects)
    : (statusEffects ?? {})
  const activeStatuses = STATUS_IDS.filter(s => statusObj[s] > 0)
  const activeTokens   = Object.entries(tokens ?? {}).filter(([, n]) => n > 0)

  const attackSlots  = Array.from({ length: 4 }, (_, i) => mat.attackMoves?.[i]  ?? null)
  const defenseSlots = Array.from({ length: 2 }, (_, i) => mat.defenseMoves?.[i] ?? null)

  const lvl = Math.max(0, Math.min(8, level))
  const lvlPos = levelXY(lvl)

  return (
    <div
      className={`relative select-none ${flipped ? 'rotate-180' : ''}`}
      style={{
        // Fit the whole mat inside the available area (never cropped);
        // leftover space shows the page background.
        width: slotsReserve ? MAT_WIDTH_WITH_SLOTS : 'min(100cqw, calc(100cqh * 16 / 9))',
        marginLeft: sideSlots && !sideSlots.heldOnly ? `calc(${MAT_WIDTH_WITH_SLOTS} * ${SLOT_RESERVE - 1})` : undefined,
        marginRight: sideSlots && sideSlots.heldOnly ? `calc(${MAT_WIDTH_WITH_SLOTS} * 0.17)` : undefined,
        aspectRatio: '16 / 9',
        containerType: 'inline-size',
        outline: isActive ? `3px solid ${info.colour}` : 'none',
        boxShadow: '0 10px 30px rgba(0,0,0,0.55)',
      }}
    >
      {/* Mat artwork — shown in full */}
      <img
        src={`/assets/optimized/mats/${pokemonId}sMat.webp`}
        alt={`${info.label} mat`}
        className="absolute inset-0 w-full h-full object-contain pointer-events-none"
        draggable={false}
      />

      {/* ── Info-tip zones over printed parts of the mat ── */}
      <Tooltip content={<Tip title={`${info.passive} (Passive)`} colour={info.colour}>
        {info.passiveDesc}
        {pokemonId === 'charizard' && (
          <div className="mt-1 font-bold" style={{ color: blazeOn ? BONUS_COLOUR.blaze : '#9ca3af' }}>
            {blazeOn
              ? `Blaze is ACTIVE: Fire moves deal +2 damage (HP ${hp} is at or below 1/4 of the starting ${startingHp}, which is ${blazeThreshold}).`
              : `Blaze is not active: it turns on at ${blazeThreshold} HP or less (1/4 of the starting ${startingHp}). HP is ${hp}.`}
          </div>
        )}
      </Tip>} side="right" maxW={260}>
        <div style={box(ZONES.passive)} />
      </Tooltip>

      <Tooltip
        content={
          <Tip title={`Type: ${info.typing}`} colour={info.colour}>
            {info.label}&apos;s deck primarily uses {info.deckTypes} type moves.
            Attacks are compared with the defender&apos;s type: Enhanced +2 damage, Weakened -2, Neutral 0.
          </Tip>
        }
        side="bottom"
        maxW={260}
      >
        <div style={box(ZONES.type)} />
      </Tooltip>

      {STAT_ROWS.map(row => {
        const v = Math.max(0, Math.min(6, stats[row.key] ?? 0))
        return (
          <Tooltip
            key={row.key}
            side="left"
            maxW={260}
            content={
              <div>
                <div className="font-bold text-white mb-1">{row.label}: {v} / 6</div>
                <div className="text-white/60 text-[10px] leading-snug mb-1">{row.info}</div>
                <div className="text-[10px] leading-snug">
                  Current bonus: <span className="text-green-300 font-bold">+{thresholdBonus(v)}</span>
                  <br />
                  <span className="text-white/60">{THRESHOLD_TEXT}</span>
                </div>
              </div>
            }
          >
            <div style={box([1310, row.y - 26, 205, 52])} />
          </Tooltip>
        )
      })}

      <Tooltip
        side="left"
        maxW={260}
        content={
          <div>
            <div className="font-bold text-white mb-1">Level {lvl} / 8</div>
            <ul className="text-white/60 text-[10px] space-y-0.5 leading-snug">
              <li>• Everyone starts at Level 0 (max Level 8)</li>
              <li>• Leveling up costs <b>5 EP and 5 AP</b></li>
              <li>• Each level up heals <b>3 HP</b> (cannot exceed max HP)</li>
              <li>• Levels 1–4: <b>2 stat points</b> per level</li>
              <li>• Levels 5–8: <b>1 stat point</b> per level</li>
              <li>• 12 total stat points at max level; each stat caps at 6</li>
            </ul>
          </div>
        }
      >
        <div style={box(ZONES.levels)} />
      </Tooltip>

      {/* Stat / level markers sitting on the printed numbers */}
      {STAT_ROWS.map(row => (
        <Marker
          key={row.key}
          x={statX(Math.max(0, Math.min(6, stats[row.key] ?? 0)))}
          y={row.y}
          d={30}
          colour="#facc15"
        />
      ))}
      <Marker x={lvlPos.x} y={lvlPos.y} d={34} colour="#22d3ee" />

      {/* ── HP strip ── */}
      <HpStrip hp={hp} startingHp={startingHp} maxHp={maxHp} colour={info.colour} label={playerLabel} />

      {/* ── Status effects + boost / drain tokens ── */}
      {(activeStatuses.length > 0 || activeTokens.length > 0) && (
        <div
          style={{
            ...box(ZONES.tokens),
            display: 'flex', flexWrap: 'wrap', alignContent: 'flex-start', gap: '2%',
          }}
        >
          {activeStatuses.map(s => (
            <Tooltip
              key={s}
              side="bottom"
              maxW={240}
              content={<Tip title={`${STATUS_DETAILS[s].label}${statusObj[s] > 1 ? ` ×${statusObj[s]}` : ''}`}>{STATUS_DETAILS[s].desc}</Tip>}
            >
              <div style={{ width: '30%', aspectRatio: '1 / 1' }}>
                <TokenBadge tokenId={s} size="100%" count={statusObj[s]} />
              </div>
            </Tooltip>
          ))}
          {activeTokens.map(([id, n]) => {
            const td = TOKEN_DETAILS[id]
            return (
              <Tooltip
                key={id}
                side="bottom"
                maxW={240}
                content={<Tip title={`${td?.label ?? id}${n > 1 ? ` ×${n}` : ''}`}>{td?.desc ?? ''}</Tip>}
              >
                <div style={{ width: '30%', aspectRatio: '1 / 1' }}>
                  <TokenBadge tokenId={id} size="100%" count={n} />
                </div>
              </Tooltip>
            )
          })}
        </div>
      )}

      {/* ── Attack cards ON the printed outlines ── */}
      {attackSlots.map((card, i) => (
        <MatSlot
          key={`atk-${i}`}
          rect={ZONES.attack[i]}
          card={card}
          zone="attack"
          index={i}
          canPlace={placeZone === 'attack'}
          onCardClick={onCardClick}
          onDropCard={() => onSlotDrop?.('attack', i)}
          canDrag={canDragMat}
          onCardDragStart={onMatDragStart}
          onCardDragEnd={onMatDragEnd}
          onContext={onCardContext}
          glow={card ? glowIds[card.id] : null}
          onHover={onHover}
          bonus={card && cardInfo ? cardInfo(card) : null}
        />
      ))}

      {/* ── Defense cards ON the printed outlines ── */}
      {defenseSlots.map((card, i) => (
        <MatSlot
          key={`def-${i}`}
          rect={ZONES.defense[i]}
          card={card}
          zone="defense"
          index={i}
          canPlace={placeZone === 'defense'}
          onCardClick={onCardClick}
          onDropCard={() => onSlotDrop?.('defense', i)}
          canDrag={canDragMat}
          onCardDragStart={onMatDragStart}
          onCardDragEnd={onMatDragEnd}
          onContext={onCardContext}
          glow={card ? glowIds[card.id] : null}
          onHover={onHover}
          bonus={card && cardInfo ? cardInfo(card) : null}
        />
      ))}

      {/* ── Deck + discard on their printed outlines ── */}
      <DeckPile count={deckCount} canDraw={canDraw} onClick={onDeckClick} />
      <DiscardPile cards={discard} onCardClick={onCardClick} onDropCard={onDiscardDrop} dropActive={discardActive} onHover={onHover} onContext={onDiscardContext} />

      {/* ── EP / AP dials resting on the rectangular points zone ── */}
      <div style={box(ZONES.epDial)}>
        <ResourceDial pokemonId={pokemonId} type="ep" value={ep} />
      </div>
      <div style={box(ZONES.apDial)}>
        <ResourceDial pokemonId={pokemonId} type="ap" value={ap} />
      </div>

      {/* ── Use Item (top) and Sell Cards (bottom): outside the mat's left edge,
            card-slot sized and evenly spaced down the mat's height ── */}
      {sideSlots && sideSlots.heldOnly && (
        <div
          aria-hidden="true"
          style={{
            ...FRAME_STYLE,
            left: `${-(SIDE_SLOT_W + 2.4 + SLOT_FRAME_X)}%`, width: `${SIDE_SLOT_W + 2 * SLOT_FRAME_X}%`,
            top: `${(100 - SIDE_SLOT_H) / 2 - SLOT_FRAME_Y}%`, height: `${SIDE_SLOT_H + 2 * SLOT_FRAME_Y}%`,
          }}
        />
      )}
      {sideSlots && sideSlots.heldOnly && (
        <SideSlot
          side="left"
          col={0}
          top={(100 - SIDE_SLOT_H) / 2}
          icon={null}
          title="Held Item"
          hint="Their held item shows here"
          card={heldItem?.card ?? null}
          badge={heldItem ? (heldItem.remaining != null ? `${heldItem.remaining} upkeep${heldItem.remaining === 1 ? '' : 's'} left` : 'in use') : null}
          onCardClick={sideSlots.onHeldClick}
          onCardHover={sideSlots.onHeldHover}
          tip={
            <Tip title="Opponent's Held Item">
              The Held item your opponent is using sits here, face up, until it is used up or discarded.
            </Tip>
          }
        />
      )}
      {sideSlots && !sideSlots.heldOnly && (
        <>
          <div
            aria-hidden="true"
            style={{
              ...FRAME_STYLE,
              left: `${-(2 * SIDE_SLOT_W + 4.8 + SLOT_FRAME_X)}%`, width: `${2 * SIDE_SLOT_W + 2.4 + 2 * SLOT_FRAME_X}%`,
              top: `${(100 - 2 * SIDE_SLOT_H) / 3 - SLOT_FRAME_Y}%`,
              height: `${(100 - 2 * SIDE_SLOT_H) / 3 + 2 * SIDE_SLOT_H + SLOT_FRAME_Y * 2}%`,
            }}
          />
          <SideSlot
            col={1}
            top={(100 - SIDE_SLOT_H) / 2}
            icon={null}
            title="Held Item"
            hint="Held items you use sit here"
            active={sideSlots.heldActive}
            onDropCard={sideSlots.onHeldDrop}
            card={heldItem?.card ?? null}
            badge={heldItem ? (heldItem.remaining != null ? `${heldItem.remaining} upkeep${heldItem.remaining === 1 ? '' : 's'} left` : 'in use') : null}
            canDrag={sideSlots.canDragHeld}
            onCardClick={sideSlots.onHeldClick}
            onCardHover={sideSlots.onHeldHover}
            onCardDragStart={sideSlots.onHeldDragStart}
            onCardDragEnd={sideSlots.onHeldDragEnd}
            tip={
              <Tip title="Held Item">
                Use a Held item from your hand and it sits here while it is active, so you can see it. It is discarded
                when its last turn is up. You can also drag it to the discard pile. Only 1 Held item at a time.
              </Tip>
            }
          />
          <SideSlot
            top={(100 - 2 * SIDE_SLOT_H) / 3}
            icon={null}
            title="Use Item"
            hint="Drag an item here"
            active={sideSlots.useActive}
            onDropCard={sideSlots.onUseDrop}
            tip={
              <Tip title="Use Item">
                Drag an item card from your hand here to use it. Only 1 item can be used each turn, and the item&apos;s
                EP cost is paid. Items go to the discard pile; Held items go to the Held Item slot instead.
              </Tip>
            }
          />
          <SideSlot
            top={(100 - 2 * SIDE_SLOT_H) / 3 * 2 + SIDE_SLOT_H}
            icon={null}
            title="Sell Cards"
            hint="Drag a hand card here"
            active={sideSlots.sellActive}
            onDropCard={sideSlots.onSellDrop}
            tip={
              <Tip title="Sell Cards">
                Drag a card from your hand here to sell it for <b>1 EP and 1 AP</b>. Sold cards go face up into the
                discard pile. Cards on your mat can&apos;t be sold, only discarded.
              </Tip>
            }
          />
        </>
      )}

      {/* ── Level Up / Stat Points / "+" buttons: just outside the mat's right edge ── */}
      {controls && (
        <>
          {/* frame behind the "+" buttons: just wide enough for them */}
          <div
            aria-hidden="true"
            style={{
              ...FRAME_STYLE,
              left: `calc(100% + 0.8cqw - ${FRAME_PAD})`,
              width: `calc(${PLUS_SIZE} + 2 * ${FRAME_PAD})`,
              top: `calc(${(STAT_ROWS[0].y / MAT_H) * 100}% - ${PLUS_SIZE} / 2 - ${FRAME_PAD})`,
              height: `calc(${((STAT_ROWS[STAT_ROWS.length - 1].y - STAT_ROWS[0].y) / MAT_H) * 100}% + ${PLUS_SIZE} + 2 * ${FRAME_PAD})`,
            }}
          />
          {STAT_ROWS.map(row => (
            <StatPlusButton
              key={row.key}
              row={row}
              value={Math.max(0, Math.min(6, stats[row.key] ?? 0))}
              state={controls.addStat(row.key)}
              onClick={() => controls.onAddStat(row.key)}
            />
          ))}
          {/* Level Up / Stat Points / Refine / Undo: one framed column pinned to the bottom of the mat,
              so the buttons sit together, low, with room between them and the "+" buttons above */}
          <div
            style={{
              ...FRAME_STYLE,
              pointerEvents: 'auto',
              left: `calc(100% + 0.8cqw - ${FRAME_PAD})`,
              bottom: `calc(-1 * ${FRAME_PAD})`,
              width: `calc(${CONTROLS_W} + 2 * ${FRAME_PAD})`,
              padding: FRAME_PAD,
              display: 'flex', flexDirection: 'column', gap: '0.4rem',
            }}
          >
            <LevelUpBox
              level={lvl}
              statPoints={statPoints}
              state={controls.levelUp}
              onClick={controls.onLevelUp}
              refine={controls.refine}
              onRefine={controls.onRefine}
            />
            <UndoBox label={controls.undoLabel} onClick={controls.onUndo} />
          </div>
        </>
      )}
    </div>
  )
}
