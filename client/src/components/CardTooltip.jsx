/**
 * CardTooltip.jsx
 *
 * A floating panel (via React Portal) that shows full card details
 * when hovering a card in hand, on the mat, or in the discard pile.
 *
 * Props
 * ─────
 * card {object|null}  The card data object from cards.json (or null to hide)
 */
import { createPortal } from 'react-dom'

const TYPE_COLOUR = {
  fire:          '#f97316',
  flying:        '#38bdf8',
  dragon:        '#6366f1',
  ghost:         '#a855f7',
  poison:        '#d946ef',
  dark:          '#64748b',
  electric:      '#eab308',
  steel:         '#94a3b8',
  fairy:         '#ec4899',
  psychic:       '#f43f5e',
  normal:        '#a8a29e',
  water:         '#3b82f6',
  grass:         '#22c55e',
  ice:           '#67e8f9',
  fighting:      '#dc2626',
  rock:          '#92400e',
  ground:        '#ca8a04',
  bug:           '#84cc16',
}

const CARD_TYPE_LABEL = {
  attack:         '⚔️ Attack',
  specialAttack:  '✨ Special Attack',
  defense:        '🛡️ Defense',
  specialDefense: '💫 Special Defense',
  item:           '🎒 Item',
  token:          '🪙 Token',
}

const STAT_LABEL = {
  attack:         'Attack',
  specialAttack:  'Sp Atk',
  defense:        'Defense',
  specialDefense: 'Sp Def',
}

export default function CardTooltip({ card }) {
  if (!card) return null

  const typeColor = TYPE_COLOUR[card.typing] ?? '#6b7280'

  const content = (
    <div className="flex flex-col gap-2" style={{ minWidth: 160, maxWidth: 240 }}>
      {/* Card image preview */}
      <img
        src={card.imagePath}
        alt={card.name}
        className="w-full rounded-md object-cover"
        style={{ aspectRatio: '3/4' }}
      />

      {/* Name + type */}
      <div>
        <div className="font-black text-sm text-white">{card.name}</div>
        <div className="flex items-center gap-1.5 mt-0.5">
          <span
            className="text-[10px] font-bold px-1.5 py-0.5 rounded"
            style={{ background: typeColor + '33', color: typeColor, border: `1px solid ${typeColor}66` }}
          >
            {card.typing ? card.typing.charAt(0).toUpperCase() + card.typing.slice(1) : 'General'}
          </span>
          <span className="text-[10px] text-white/50">
            {CARD_TYPE_LABEL[card.cardType] ?? card.cardType}
          </span>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
        {card.apCost > 0 && (
          <>
            <span className="text-white/50">AP Cost</span>
            <span className="text-cyan-300 font-bold">{card.apCost} AP</span>
          </>
        )}
        {card.epCost > 0 && (
          <>
            <span className="text-white/50">EP Cost</span>
            <span className="text-amber-300 font-bold">{card.epCost} EP</span>
          </>
        )}
        {card.baseDamage > 0 && (
          <>
            <span className="text-white/50">Base Damage</span>
            <span className="text-red-300 font-bold">{card.baseDamage}</span>
          </>
        )}
        {card.baseBlock > 0 && (
          <>
            <span className="text-white/50">Defense</span>
            <span className="text-blue-300 font-bold">{card.baseBlock}</span>
          </>
        )}
        {card.stat && (
          <>
            <span className="text-white/50">Stat Used</span>
            <span className="text-white/80 font-semibold">{STAT_LABEL[card.stat] ?? card.stat}</span>
          </>
        )}
      </div>

      {/* Effect */}
      {card.effect && (
        <p className="text-[10px] text-white/60 leading-snug border-t border-white/10 pt-1.5">
          {card.effect}
        </p>
      )}

      {/* Keywords */}
      {card.keywords?.length > 0 && (
        <div className="flex flex-wrap gap-1 border-t border-white/10 pt-1">
          {card.keywords.map(kw => (
            <span key={kw} className="text-[9px] px-1.5 py-0.5 rounded bg-white/10 text-white/60">
              {kw}
            </span>
          ))}
        </div>
      )}
    </div>
  )

  return createPortal(
    <div
      className="
        fixed z-[9999] pointer-events-none
        left-4 top-1/2 -translate-y-1/2
        p-3 rounded-xl
        bg-black/95 border border-white/20
        shadow-2xl backdrop-blur-sm
      "
    >
      {content}
    </div>,
    document.body
  )
}
