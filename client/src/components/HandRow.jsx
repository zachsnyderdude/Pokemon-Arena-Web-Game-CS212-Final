/**
 * HandRow.jsx  (vertical hand)
 *
 * Cards sit in overlapping columns to the RIGHT of a mat. The hand always
 * starts at the top of the first column and fills downwards with no empty
 * spots. When a column is full (it reaches the bottom of the screen) the next
 * card starts a new column to the right, and the mat area shrinks to make room
 * (the first column is pushed left).
 *
 * You can reorder your own hand: drag a card onto another card in your hand and
 * it takes that card's spot; that card and everything after it shift down. Cards
 * can never be left in an empty spot.
 *
 * Sizing uses container-query units of the parent row, which must have
 * `container-type: size` (App.jsx's BoardRow does).
 *
 * Props
 * ─────
 * hand           {object[]}  card objects
 * label          {string}    caption above the hand
 * faceDown       {boolean}   true for the opponent's hand (hidden information)
 * canDrag        {boolean}   hand cards may be dragged (to the mat or to reorder)
 * onCardClick    {fn}        (card) => void — opens the big card overlay
 * onHover        {fn}        (card|null, rect) => void — enlarged hover preview
 * onDragStart    {fn}        (card) => void
 * onDragEnd      {fn}        () => void
 * onReorder      {fn}        (targetCard) => void — the dragged card was dropped on targetCard
 * onCardContext   {fn}        (card, event) => void — right click on a hand card
 * glowIds         {object}    { [cardId]: 'gold' } highlight while a card's menu is open
 * maxHand        {number}    hand-size rule (5)
 */
import { useState } from 'react'
import Card    from './Card'
import Tooltip from './Tooltip'

const CARD_H = 23   // cqh
const STEP   = 17   // cqh between card tops (overlap): 4 × 17 + 23 = 91 cqh for 5 cards
const PER_COL = 5   // cards that fit down one column
const CARD_W = CARD_H * (5 / 7)   // cqh
const COL_GAP = 1   // cqh between columns

export default function HandRow({
  hand        = [],
  label       = 'Hand',
  faceDown    = false,
  canDrag     = false,
  onCardClick,
  onHover,
  onDragStart,
  onDragEnd,
  onReorder,
  onCardContext,
  glowIds     = {},
  maxHand     = 5,
}) {
  const [overId, setOverId] = useState(null)   // card currently under a dragged hand card

  const cols = Math.max(1, Math.ceil(hand.length / PER_COL))
  const width = `${cols * CARD_W + (cols - 1) * COL_GAP + 4}cqh`

  return (
    <div
      className="relative z-20 flex flex-col items-center shrink-0 rounded-lg bg-black/45 backdrop-blur-sm"
      style={{ width, height: '100%', transition: 'width 0.2s' }}
    >
      <span className="text-[9px] font-bold text-white/60 uppercase tracking-widest py-1 text-center leading-tight">
        {label} ({hand.length}/{maxHand})
      </span>

      <div className="relative flex-1 w-full" style={{ minHeight: 0 }}>
        {hand.map((card, i) => {
          const col = Math.floor(i / PER_COL)
          const row = i % PER_COL
          const common = {
            position: 'absolute',
            left: `calc(50% - ${(cols * CARD_W + (cols - 1) * COL_GAP) / 2}cqh + ${col * (CARD_W + COL_GAP)}cqh)`,
            top: `${row * STEP}cqh`,
            width: `${CARD_W}cqh`,
            height: `${CARD_H}cqh`,
            zIndex: row + 1,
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
            <div
              key={card?.id ?? i}
              style={{
                ...common,
                // insertion cue: the card under the dragged one lights up
                outline: overId === card?.id ? '3px solid #facc15' : 'none',
                borderRadius: 6,
              }}
              className="hover:!z-50"
              onDragOver={(e) => { if (onReorder) e.preventDefault() }}
              onDragEnter={() => onReorder && setOverId(card?.id)}
              onDragLeave={() => setOverId(id => (id === card?.id ? null : id))}
              onDrop={(e) => {
                if (!onReorder) return
                e.preventDefault()
                setOverId(null)
                onReorder(card)
              }}
            >
              <Card
                cardData={card}
                size="fill"
                draggable={canDrag}
                onClick={onCardClick}
                onHover={onHover}
                onContextMenu={onCardContext}
                glow={glowIds[card?.id] ?? null}
                onDragStart={onDragStart}
                onDragEnd={() => { setOverId(null); onDragEnd?.() }}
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
              style={{ width: `${CARD_W}cqh`, height: `${CARD_H}cqh` }}
            />
          </Tooltip>
        )}
      </div>
    </div>
  )
}
