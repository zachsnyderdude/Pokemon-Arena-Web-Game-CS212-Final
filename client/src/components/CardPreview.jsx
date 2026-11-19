/**
 * CardPreview.jsx
 *
 * The enlarged card that appears NEXT TO a card you hover (on the mat, in your
 * hand or on the discard pile) so it can be read without clicking it. It is not
 * the click overlay: nothing in it is interactive.
 *
 * Beside the card it can show a value line:
 *   "Damage: 3 + 2 = 5"   only while it is your turn to ATTACK, on an attack card
 *   "Defense: 3 + 1 = 4"  only while you are DEFENDING, on a defense card
 * so the line never confuses which phase you are in.
 *
 * Props
 * ─────
 * card    {object|null}  hovered card
 * rect    {DOMRect}      where the hovered card is on screen (to place the preview beside it)
 * line    {object|null}  { label: 'Damage' | 'Defense', bonus: cardBonuses() result, notes: [] }
 */
import { createPortal } from 'react-dom'
import { BonusLine } from './BonusLine'
import CardBonusBadge from './CardBonusBadge'

const CARD_ASPECT = 750 / 1050
const GAP = 12

export default function CardPreview({ card, rect, line, bonus = null }) {
  if (!card || !rect) return null

  const vw = window.innerWidth
  const vh = window.innerHeight

  // Enlarged card: big enough to read, but always fully on screen
  const h = Math.min(vh * 0.62, 560)
  const w = h * CARD_ASPECT
  const panelW = line ? 190 : 0

  // Put it on the side of the hovered card that has more room
  const roomRight = vw - rect.right
  const roomLeft  = rect.left
  const total = w + (line ? panelW + 8 : 0) + GAP
  const goRight = roomRight >= total || roomRight >= roomLeft
  let left = goRight ? rect.right + GAP : rect.left - GAP - total
  left = Math.max(8, Math.min(left, vw - total - 8))

  const centreY = rect.top + rect.height / 2
  const top = Math.max(8, Math.min(centreY - h / 2, vh - h - 8))

  // If the value panel is on the far side from the screen edge keep it next to the card
  const panelLeft = goRight

  return createPortal(
    <div
      className="fixed z-[9400] pointer-events-none flex items-start gap-2"
      style={{ left, top, flexDirection: panelLeft ? 'row' : 'row-reverse' }}
    >
      <div className="relative shrink-0" style={{ width: w, height: h, containerType: 'inline-size' }}>
        <img
          src={card.imagePath}
          alt={card.name}
          draggable={false}
          className="rounded-xl shadow-2xl border border-white/20"
          style={{ width: w, height: h }}
        />
        <CardBonusBadge bonus={bonus} />
      </div>

      {line && (
        <div
          className="rounded-xl bg-black/90 border border-white/25 shadow-2xl p-3 text-white"
          style={{ width: panelW }}
        >
          <div className="text-lg font-black leading-tight">
            {line.label}: {line.text ? <span className="text-sm font-bold">{line.text}</span> : <BonusLine b={line.bonus} />}
          </div>
          {line.notes?.length > 0 && (
            <div className="mt-2 text-[11px] leading-snug text-yellow-300 font-semibold">
              {line.notes.map((n, i) => <div key={i}>{n}</div>)}
            </div>
          )}
        </div>
      )}
    </div>,
    document.body
  )
}
