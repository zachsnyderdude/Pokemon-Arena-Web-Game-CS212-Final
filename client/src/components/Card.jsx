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
 * size      {string}   'sm' | 'md' | 'lg' | 'fill'  (default 'md')
 *                      'fill' stretches to its parent (used for mat slots, where
 *                      the parent is positioned over the printed card outline)
 * selected  {boolean}  highlights with a coloured glow ring
 * disabled  {boolean}  dims the card and removes pointer events
 * faceDown  {boolean}  shows the card back instead of the front
 * onClick   {function} called when the card is clicked: (cardData) => void
 * onHover   {function} called with (cardData, rect) on mouse enter and (null) on leave —
 *                      drives the enlarged hover preview (App.jsx → CardPreview)
 * draggable {boolean}  allow dragging (hand cards); onDragStart/onDragEnd get (cardData)
 * onContextMenu {function} right click: (cardData, event) => void
 * bonus     {object}   engine card info (game.cardInfo): its "+2 / -1" damage / defense bonus text is laid on the card
 * glow      {string}   'red' (attack) | 'blue' (defense) | 'gold' (hand card menu) highlight
 * className {string}   extra classes forwarded to the outer wrapper
 */
import { useCardRegistry } from '../hooks/useCardRegistry'
import CardBonusBadge from './CardBonusBadge'

const SIZE_MAP = {
  sm:   { w: 52,  h: 73  },
  md:   { w: 76,  h: 106 },
  lg:   { w: 110, h: 154 },
  fill: { w: '100%', h: '100%' },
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
  draggable = false,
  onDragStart,
  onDragEnd,
  onContextMenu,
  glow      = null,
  bonus     = null,
  className = '',
}) {
  const { getCard } = useCardRegistry()
  const card = cardDataProp ?? (cardId ? getCard(cardId) : null)

  const { w, h } = SIZE_MAP[size] ?? SIZE_MAP.md
  const isFill = size === 'fill'

  const wrapperCls = [
    'game-card relative select-none',
    isFill
      ? 'drop-shadow-lg'
      : 'flex-shrink-0 rounded-md overflow-hidden shadow-lg border border-white/10',
    'transition-all duration-150',
    selected ? 'ring-2 ring-yellow-400 ring-offset-1 ring-offset-black/50 scale-105' : '',
    disabled
      ? 'opacity-50 pointer-events-none'
      : faceDown ? '' : 'cursor-pointer hover:shadow-yellow-400/20',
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
      style={{
        width: w, height: h,
        containerType: 'inline-size',
        ...(glow && {
          borderRadius: '6%',
          // Thick solid ring + two soft halos so the chosen card is obvious at any size
          boxShadow: glow === 'red'
            ? '0 0 0 6px #ff2e2e, 0 0 22px 10px rgba(255,60,60,0.95), 0 0 56px 22px rgba(255,40,40,0.55)'
            : glow === 'gold'
              ? '0 0 0 5px #facc15, 0 0 18px 8px rgba(250,204,21,0.9)'
              : '0 0 0 6px #3da0ff, 0 0 22px 10px rgba(70,160,255,0.95), 0 0 56px 22px rgba(40,130,255,0.55)',
        }),
      }}
      onClick={() => !disabled && onClick?.(card)}
      onMouseEnter={(e) => !faceDown && onHover?.(card, e.currentTarget.getBoundingClientRect())}
      onMouseLeave={() => onHover?.(null)}
      onContextMenu={(e) => {
        // A right click is never the browser menu on a card.
        e.preventDefault()
        if (!disabled) onContextMenu?.(card, e)
      }}
      draggable={draggable && !disabled}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', card?.id ?? '')
        e.dataTransfer.effectAllowed = 'move'
        onHover?.(null)        // the enlarged preview must not follow a drag
        onDragStart?.(card)
      }}
      onDragEnd={() => onDragEnd?.(card)}
    >
      {/* Card image — the image itself already shows all info */}
      <img
        src={imgSrc}
        alt={faceDown ? 'Face-down card' : (card?.name ?? 'card')}
        className={`w-full h-full ${isFill ? 'object-contain' : 'object-cover'}`}
        draggable={false}
        loading="eager"
      />
      {!faceDown && <CardBonusBadge bonus={bonus} />}
    </div>
  )
}
