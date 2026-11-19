/**
 * BonusLine.jsx
 *
 * Shared way of writing a damage / block value with its modifiers:
 *   no modifiers  →  "3"
 *   bonuses       →  "3 + 2 + 2 = 7"     (each bonus in its own colour)
 *   reductions    →  "3 - 1 = 2"         (the minus is real subtraction, in red)
 *
 * `b` is the object returned by cardBonuses() in data/combatBonuses.js.
 */
import { partColour } from '../data/combatBonuses'

export function BonusLine({ b }) {
  if (!b || !b.parts?.length) return <span>{b?.base ?? 0}</span>
  return (
    <span>
      {b.base}
      {b.parts.map((p, i) => (
        <span key={i} style={{ color: partColour(p), fontWeight: 800 }}>
          {' '}{p.value < 0 ? '-' : '+'} {Math.abs(p.value)}
        </span>
      ))}
      <span style={{ opacity: 0.6 }}>{' = '}</span>
      <b>{b.total}</b>
    </span>
  )
}

/** Sentence fragments such as "+2 from your Attack stat" for tooltips. */
export function PartSentences({ b, statLabel, lead = '' }) {
  return (
    <>
      {b.parts.map((p, i) => {
        const text =
          p.key === 'stat'  ? `from your ${statLabel} stat` :
          p.key === 'blaze' ? 'from Blaze (HP at or below 1/4 of starting HP)' :
          `from your ${p.label}`
        return (
          <span key={i}>
            {i > 0 ? ', ' : lead}
            <b style={{ color: partColour(p) }}>{p.value < 0 ? '-' : '+'}{Math.abs(p.value)}</b> {text}
          </span>
        )
      })}
    </>
  )
}
