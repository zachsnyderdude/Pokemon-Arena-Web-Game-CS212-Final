/**
 * HandRow.jsx  (vertical hand column)
 *
 * A column of overlapping cards that sits to the RIGHT of a mat (from the way
 * that mat is facing), so the mat itself can use the full screen width.
 *
 * Sizing uses container-query units of the parent row, which must have
 * `container-type: size` (App.jsx's BoardRow does). Five cards overlap so the
 * whole hand always fits the row height.
 *
 * Props
 * ─────
 * hand           {object[]}  card objects
 * label          {string}    caption above the column
 * faceDown       {boolean}   true for the opponent's hand (hidden information)
 * canDrag        {boolean}   hand cards may be dragged onto the mat
 * onCardClick    {fn}        (card) => void — opens the big card overlay
 * onDragStart    {fn}        (card) => void
 * onDragEnd      {fn}        () => void
 * maxHand        {number}    hand-size rule (5)
 */
import Card    from './Card'
import Tooltip from './Tooltip'

const CARD_H = 23   // cqh
const STEP   = 17   // cqh between card tops (overlap): 4 × 17 + 23 = 91 cqh for 5 cards

export default function HandRow({
  hand        = [],
  label       = 'Hand',
  faceDown    = false,
  canDrag     = false,
  onCardClick,
  onDragStart,
  onDragEnd,
  maxHand     = 5,
}) {
  return (
    <div
      className="relative z-20 flex flex-col items-center shrink-0 rounded-lg bg-black/45 backdrop-blur-sm"
      style={{ width: `${CARD_H * (5 / 7) + 4}cqh`, height: '100%' }}
    >
      <span className="text-[9px] font-bold text-white/60 uppercase tracking-widest py-1 text-center leading-tight">
        {label} ({hand.length}/{maxHand})
      </span>

      <div
        className="relative flex-1 w-full"
        style={{ minHeight: 0 }}
      >
        {hand.map((card, i) => {
          const top = `${i * STEP}cqh`
          const common = {
            position: 'absolute',
            left: '50%',
            top,
            width: `${CARD_H * (5 / 7)}cqh`,
            height: `${CARD_H}cqh`,
            transform: 'translateX(-50%)',
            zIndex: i + 1,
          }
          return faceDown ? (
            <Tooltip
              key={card?.id ?? i}
              side="left"
              content={
                <div>
                  <div className="font-bold text-white mb-0.5">Hidden card</div>
                  <div className="text-white/50 text-[10px]">Your opponent&apos;s hand is face down.</div>
                </div>
              }
            >
              <div style={common}><Card cardData={card} size="fill" faceDown /></div>
            </Tooltip>
          ) : (
            <div key={card?.id ?? i} style={common} className="hover:!z-50">
              <Card
                cardData={card}
                size="fill"
                draggable={canDrag}
                onClick={onCardClick}
                onDragStart={onDragStart}
                onDragEnd={onDragEnd}
              />
            </div>
          )
        })}

        {hand.length === 0 && (
          <Tooltip
            side="left"
            content={
              <div>
                <div className="font-bold text-white mb-0.5">Empty hand</div>
                <div className="text-white/50 text-[10px]">
                  Max hand size is {maxHand} cards. You draw 1 card each Upkeep, or pay 3 EP for an extra draw.
                </div>
              </div>
            }
          >
            <div
              className="absolute left-1/2 top-0 -translate-x-1/2 rounded-md border border-dashed border-white/20"
              style={{ width: `${CARD_H * (5 / 7)}cqh`, height: `${CARD_H}cqh` }}
            />
          </Tooltip>
        )}
      </div>
    </div>
  )
}
