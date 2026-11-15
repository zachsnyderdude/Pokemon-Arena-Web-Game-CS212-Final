/**
 * Card.jsx
 *
 * Renders a single Pokémon Arena! game card from cards.json.
 * The card image itself already contains all cost/damage/type information,
 * so NO overlay badges are rendered on top of it.
 *
 * Props
 * ─────
 * cardId    {string}   camelCase card id (e.g. "flamethrower", "rareCandy")
 * cardData  {object}   optional — pass the raw card object directly instead of an id
 * size      {string}   'sm' | 'md' | 'lg' (default 'md')
 * selected  {boolean}  highlights with a coloured glow ring
 * disabled  {boolean}  dims the card and removes pointer events
 * faceDown  {boolean}  shows the card back instead of the front
 * onClick   {function} called when the card is clicked: (cardData) => void
 * onHover   {function} called with (cardData | null) on mouse enter/leave
 * className {string}   extra classes forwarded to the outer wrapper
 */
import { useCardRegistry } from '../hooks/useCardRegistry'

const SIZE_MAP = {
  sm: { w: 52,  h: 73  },
  md: { w: 76,  h: 106 },
  lg: { w: 110, h: 154 },
}

const CARD_BACK = '/assets/optimized/itemCards/pokemonCardBack.webp'

export default function Card({
  cardId,
  cardData: cardDataProp,
  size      = 'md',
  selected  = false,
  disabled  = false,
  faceDown  = false,
  onClick,
  onHover,
  className = '',
}) {
  const { getCard } = useCardRegistry()
  const card = cardDataProp ?? (cardId ? getCard(cardId) : null)

  const { w, h } = SIZE_MAP[size] ?? SIZE_MAP.md

  const wrapperCls = [
    'game-card relative rounded-md overflow-hidden select-none flex-shrink-0',
    'shadow-lg border border-white/10 transition-all duration-150',
    selected ? 'ring-2 ring-yellow-400 ring-offset-1 ring-offset-black/50 scale-105' : '',
    disabled ? 'opacity-50 pointer-events-none' : 'cursor-pointer hover:scale-105 hover:shadow-yellow-400/20',
    className,
  ].filter(Boolean).join(' ')

  if (!card && !faceDown) {
    // Loading skeleton
    return (
      <div
        className={`${wrapperCls} bg-white/5 animate-pulse`}
        style={{ width: w, height: h }}
      />
    )
  }

  const imgSrc = faceDown ? CARD_BACK : card.imagePath

  return (
    <div
      className={wrapperCls}
      style={{ width: w, height: h }}
      onClick={() => !disabled && onClick?.(card)}
      onMouseEnter={() => onHover?.(card)}
      onMouseLeave={() => onHover?.(null)}
      title={card?.name ?? ''}
    >
      {/* Card image — the image itself already shows all info */}
      <img
        src={imgSrc}
        alt={card?.name ?? 'card'}
        className="w-full h-full object-cover"
        draggable={false}
        loading="eager"
      />
    </div>
  )
}
