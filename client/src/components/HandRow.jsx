/**
 * HandRow.jsx
 *
 * A strip of cards that sits OUTSIDE the mat (so the mat stays fully visible).
 *
 * Props
 * ─────
 * hand           {object[]}  card objects
 * label          {string}    caption shown at the left
 * faceDown       {boolean}   true for the opponent's hand (hidden information)
 * size           {string}    'sm' | 'md'
 * selectedCardId {string}
 * onCardClick    {fn}        (card) => void
 * onHover        {fn}        (card|null) => void
 * maxHand        {number}    hand-size rule (5)
 */
import Card    from './Card'
import Tooltip from './Tooltip'

export default function HandRow({
  hand           = [],
  label          = 'Hand',
  faceDown       = false,
  size           = 'md',
  selectedCardId = null,
  onCardClick,
  onHover,
  maxHand        = 5,
}) {
  const slotW = size === 'sm' ? 52 : 76
  const slotH = size === 'sm' ? 73 : 106

  return (
    <div className="relative z-20 flex items-center gap-2 px-3 py-1 bg-black/45 backdrop-blur-sm">
      <span className="text-[9px] font-bold text-white/50 uppercase tracking-widest shrink-0">
        {label} ({hand.length}/{maxHand})
      </span>

      <div className="flex gap-1.5 overflow-x-auto custom-scrollbar flex-1 py-1 justify-center">
        {hand.map((card, i) => (
          faceDown ? (
            <Tooltip
              key={card?.id ?? i}
              content={
                <div>
                  <div className="font-bold text-white mb-0.5">Hidden card</div>
                  <div className="text-white/50 text-[10px]">Your opponent&apos;s hand is face down.</div>
                </div>
              }
              side="bottom"
            >
              <div><Card cardData={card} size={size} faceDown /></div>
            </Tooltip>
          ) : (
            <Card
              key={card?.id ?? i}
              cardData={card}
              size={size}
              selected={!!selectedCardId && card?.id === selectedCardId}
              onClick={onCardClick}
              onHover={onHover}
            />
          )
        ))}

        {!faceDown && hand.length < maxHand && Array.from({ length: maxHand - hand.length }).map((_, i) => (
          <Tooltip
            key={`empty-${i}`}
            content={
              <div>
                <div className="font-bold text-white mb-0.5">Empty hand slot</div>
                <div className="text-white/50 text-[10px]">
                  Max hand size is {maxHand} cards. You draw 1 card each Upkeep, or pay 3 EP for an extra draw.
                </div>
              </div>
            }
            side="top"
          >
            <div
              className="flex-shrink-0 rounded-md border border-dashed border-white/10"
              style={{ width: slotW, height: slotH }}
            />
          </Tooltip>
        ))}
      </div>
    </div>
  )
}
