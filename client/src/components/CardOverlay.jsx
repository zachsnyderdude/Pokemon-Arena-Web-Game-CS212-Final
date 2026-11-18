/**
 * CardOverlay.jsx
 *
 * Opens when a card is clicked. Shows the card much larger on a dimmed
 * backdrop. Each printed part of the card (AP cost, type, stat, damage /
 * defends, effect, EP cost, item category) is an invisible hotspot that shows
 * its own hover tooltip. Colored keywords from the effect text are listed
 * below the card as chips with their own tooltips.
 *
 * Hotspot rectangles are percentages of the 750 × 1050 card artwork.
 *
 * Props
 * ─────
 * card     {object|null}  card from cards.json (null hides the overlay)
 * player   {object}       the card owner's state: { ep, ap, stats, hp, maxHp, pokemonId,
 *                         statusEffects } (for "you have N" and the stat / Blaze bonuses)
 * onClose  {function}
 */
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import Tooltip from './Tooltip'
import {
  STAT_LABEL, STAT_INFO, thresholdBonus, THRESHOLD_TEXT, lookupKeyword,
} from '../data/rulesText'
import { cardBonuses, BONUS_COLOUR, BLAZE_BONUS } from '../data/combatBonuses'

const CW = 750
const CH = 1050
const rect = ([x, y, w, h]) => ({
  position: 'absolute',
  left:   `${(x / CW) * 100}%`,
  top:    `${(y / CH) * 100}%`,
  width:  `${(w / CW) * 100}%`,
  height: `${(h / CH) * 100}%`,
})

/* Printed regions on the card artwork */
const Z = {
  apCost:   [10, 20, 140, 175],
  type:     [600, 20, 135, 175],
  name:     [155, 50, 440, 115],
  stat:     [45, 668, 325, 97],
  damage:   [378, 668, 327, 97],
  effect:   [40, 770, 670, 240],
  // item cards
  epCost:   [15, 540, 140, 170],
  category: [208, 668, 332, 97],
  held:     [580, 540, 150, 170],
}

const TYPE_TEXT = 'Attacks are compared with the defender’s type: Enhanced +2 damage, Weakened -2, Neutral 0.'

const RESOURCE_TEXT = {
  ap: 'Ability Points (AP): spent to perform attacks, use defense moves and activate move abilities.',
  ep: 'Energy Points (EP): spent to place moves, draw extra cards, refine and level up.',
  hp: 'Health Points (HP): reduce the opponent to 0 to win. Max HP is Starting HP + 10.',
}

function Tip({ title, children }) {
  return (
    <div>
      <div className="font-bold text-white mb-0.5">{title}</div>
      <div className="text-white/70 text-[11px] leading-snug">{children}</div>
    </div>
  )
}

/** "3 +2 +2" — base value followed by each bonus in its own colour. */
export function BonusLine({ b }) {
  return (
    <span>
      {b.base}
      {b.stat > 0 && <span style={{ color: BONUS_COLOUR.stat, fontWeight: 800 }}> +{b.stat}</span>}
      {b.blaze > 0 && <span style={{ color: BONUS_COLOUR.blaze, fontWeight: 800 }}> +{b.blaze}</span>}
      {(b.stat > 0 || b.blaze > 0) && <span className="text-white/60"> = </span>}
      {(b.stat > 0 || b.blaze > 0) && <b>{b.total}</b>}
    </span>
  )
}

function cap(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''
}

function keywordTip(kw) {
  const found = lookupKeyword(kw.term)
  if (found) return <Tip title={found.label}>{found.desc}</Tip>
  const key = kw.term.toLowerCase()
  if (RESOURCE_TEXT[key]) return <Tip title={kw.term.toUpperCase()}>{RESOURCE_TEXT[key]}</Tip>
  if (kw.kind === 'type') return <Tip title={`${cap(kw.term)} type`}>{TYPE_TEXT}</Tip>
  return null
}

function Zone({ rectXYWH, tip, side = 'right', maxW = 260 }) {
  return (
    <Tooltip content={tip} side={side} maxW={maxW}>
      <div style={{ ...rect(rectXYWH), cursor: 'help' }} />
    </Tooltip>
  )
}

export default function CardOverlay({ card, player = {}, onClose }) {
  useEffect(() => {
    if (!card) return
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [card, onClose])

  if (!card) return null

  const { ep = 0, ap = 0, stats = {}, statusEffects = {} } = player
  const isItem = card.cardType === 'item'
  const isDefense = card.cardType === 'defense' || card.cardType === 'specialDefense'
  const statVal = Math.max(0, Math.min(6, stats[card.stat] ?? 0))
  const bonus = cardBonuses(card, player)
  const hasBonus = bonus.stat > 0 || bonus.blaze > 0
  const paralysed = (statusEffects.paralysis ?? 0) > 0
  const keywords = (card.effectKeywords ?? []).filter(k => keywordTip(k))

  // de-duplicate chips by lowercased term
  const seen = new Set()
  const chips = keywords.filter(k => {
    const key = k.term.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex flex-col items-center justify-center gap-3 bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <button
        onClick={onClose}
        className="absolute top-3 right-4 text-white/70 hover:text-white text-2xl font-black"
        aria-label="Close"
      >
        ×
      </button>

      {/* Card — sized by height so it always fits on screen */}
      <div
        className="relative shadow-2xl rounded-xl"
        style={{ height: 'min(78vh, calc((100vw - 2rem) * 1050 / 750))', aspectRatio: '750 / 1050', containerType: 'inline-size' }}
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={card.imagePath}
          alt={card.name}
          draggable={false}
          className="absolute inset-0 w-full h-full rounded-xl"
        />

        {!isItem && (
          <>
            <Zone
              rectXYWH={Z.apCost}
              side="bottom"
              tip={
                card.copiesLastDefense ? (
                  <Tip title="AP Cost: ?">
                    Copy Cat copies the defense card your opponent used last, so its cost is that card&apos;s
                    AP cost <b>+ {card.extraAp ?? 1} extra AP</b>. Paralysis adds 1 more.
                    <b className="text-cyan-300"> You have {ap} AP.</b>
                  </Tip>
                ) : (
                  <Tip title={`AP Cost: ${card.apCost ?? '?'}${paralysed ? ' +1' : ''}`}>
                    AP is paid when you {isDefense ? 'use this defense move' : 'declare this attack'}.
                    {paralysed
                      ? <b className="text-yellow-300"> You are Paralysed: +1 AP, so it costs {(card.apCost ?? 0) + 1} AP.</b>
                      : ' Paralysis adds 1 AP.'}
                    {' '}<b className="text-cyan-300">You have {ap} AP.</b>
                  </Tip>
                )
              }
            />
            <Zone
              rectXYWH={Z.type}
              side="bottom"
              tip={<Tip title={`Type: ${cap(card.typing)}`}>{TYPE_TEXT}</Tip>}
            />
            <Zone
              rectXYWH={Z.stat}
              side="top"
              tip={
                <Tip title={`Stat: ${STAT_LABEL[card.stat] ?? card.stat}`}>
                  {STAT_INFO[card.stat]}
                  <br />
                  <b className="text-green-300">
                    You have {statVal}/6 (bonus +{thresholdBonus(statVal)})
                  </b>
                  <br />
                  <span className="text-white/50">{THRESHOLD_TEXT}</span>
                </Tip>
              }
            />
            <Zone
              rectXYWH={Z.damage}
              side="top"
              tip={
                card.copiesLastDefense ? (
                  <Tip title="Defends: ?">
                    Copy Cat blocks exactly what the defense card your opponent last used blocks. It can&apos;t
                    be used until your opponent has used a defense card.
                  </Tip>
                ) : isDefense ? (
                  <Tip title={<>Defends: <BonusLine b={bonus} /></>}>
                    The printed block value is subtracted from the incoming card damage
                    {bonus.stat > 0 && <>, plus <b style={{ color: BONUS_COLOUR.stat }}>+{bonus.stat}</b> from your {STAT_LABEL[bonus.statKey]} stat</>}.
                    Defense cards block card damage only and do not affect stat damage.
                  </Tip>
                ) : (
                  <Tip title={<>Damage: <BonusLine b={bonus} /></>}>
                    Printed damage{' '}
                    {bonus.stat > 0 && <><b style={{ color: BONUS_COLOUR.stat }}>+{bonus.stat}</b> from your {STAT_LABEL[bonus.statKey]} stat </>}
                    {bonus.blaze > 0 && <><b style={{ color: BONUS_COLOUR.blaze }}>+{BLAZE_BONUS}</b> from Blaze (HP at or below 1/4) </>}
                    {bonus.burned && <b className="text-red-300">(Burn: stat bonuses are off) </b>}
                    {!hasBonus && !bonus.burned && '(no bonuses right now) '}
                    — then typing (+2 / -2) is added and the opponent&apos;s matching stat and defense card are
                    subtracted. Dealing damage grants 1 EP.
                  </Tip>
                )
              }
            />
          </>
        )}

        {isItem && (
          <>
            <Zone
              rectXYWH={Z.epCost}
              side="right"
              tip={
                <Tip title={`EP Cost: ${card.epCost ?? 0}`}>
                  EP is paid when you use this item. Only 1 item can be used each turn.
                  <b className="text-amber-300"> You have {ep} EP.</b>
                </Tip>
              }
            />
            <Zone
              rectXYWH={Z.category}
              side="top"
              tip={<Tip title={`Item: ${card.category ?? ''}`}>Item cards are played from your hand. Only 1 item can be used each turn; most are played in the Main Phase.</Tip>}
            />
            {card.held && (
              <Zone
                rectXYWH={Z.held}
                side="left"
                tip={<Tip title="Held">This item stays in play after it is used.</Tip>}
              />
            )}
          </>
        )}

        {/* Live bonus badge placed beside the printed damage / defends number */}
        {!isItem && hasBonus && (
          <div
            className="absolute pointer-events-none flex flex-col items-start justify-center font-black"
            style={{ ...rect([640, 668, 70, 97]), fontSize: '5.5cqw', lineHeight: 1.05, textShadow: '0 0 4px #000, 0 0 2px #000' }}
          >
            {bonus.stat > 0  && <span style={{ color: BONUS_COLOUR.stat }}>+{bonus.stat}</span>}
            {bonus.blaze > 0 && <span style={{ color: BONUS_COLOUR.blaze }}>+{bonus.blaze}</span>}
          </div>
        )}

        <Zone
          rectXYWH={Z.effect}
          side="top"
          maxW={280}
          tip={<Tip title="Effect">{card.effect}</Tip>}
        />
      </div>

      {/* Keyword chips */}
      {chips.length > 0 && (
        <div className="flex flex-wrap justify-center gap-1.5 max-w-xl" onClick={(e) => e.stopPropagation()}>
          {chips.map(k => (
            <Tooltip key={k.term} content={keywordTip(k)} side="top" maxW={260}>
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-white text-xs font-bold cursor-help">
                {k.term}
              </span>
            </Tooltip>
          ))}
        </div>
      )}
    </div>,
    document.body
  )
}
