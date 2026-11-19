/**
 * CardBonusBadge.jsx
 *
 * The live "+2 / -1" text laid over a card, right beside the number printed in its Damage / Defends
 * box. It is the same badge on the enlarged card (click), the hover preview and every card sitting on
 * a mat, so it is positioned in the card's own 750 × 1050 artwork space (percentages).
 *
 * The parent must be `position: relative` with `container-type: inline-size` so the text size follows
 * the card width (cqw units). `bonus` is the engine's game.cardInfo(...) result ({ parts: [...] }).
 */
import { partColour } from '../data/combatBonuses'

const CW = 750
const CH = 1050
const BOX = [640, 668, 70, 97]   // x, y, w, h in artwork pixels

export default function CardBonusBadge({ bonus }) {
  if (!bonus || !bonus.parts || bonus.parts.length === 0) return null
  const [x, y, w, h] = BOX
  return (
    <div
      className="absolute pointer-events-none flex flex-col items-start justify-center font-black"
      style={{
        left: `${(x / CW) * 100}%`,
        top: `${(y / CH) * 100}%`,
        width: `${(w / CW) * 100}%`,
        height: `${(h / CH) * 100}%`,
        // never smaller than 10px so it can still be read on a small mat card
        fontSize: 'max(5.5cqw, 10px)',
        lineHeight: 1.05,
        whiteSpace: 'nowrap',
        textShadow: '0 0 4px #000, 0 0 2px #000',
      }}
    >
      {bonus.parts.map((p, i) => (
        <span key={i} style={{ color: partColour(p) }}>{p.value < 0 ? '-' : '+'}{Math.abs(p.value)}</span>
      ))}
    </div>
  )
}
