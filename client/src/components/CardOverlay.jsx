/**
 * CardOverlay.jsx
 *
 * Opens when a card is clicked. Shows the card much larger on a dimmed
 * backdrop. Each printed part of the card (AP cost, type, stat, damage /
 * defends, EP cost, item category) is an invisible hotspot that shows its own
 * hover tooltip. Each colored KEYWORD in the effect text (Burn, Attack Boost,
 * AP, Sp Atk …) is also a hotspot, placed exactly on the printed word
 * (card.keywordSpots in cards.json), and explains the keyword from SPECS.
 *
 * Hotspot rectangles are percentages of the 750 × 1050 card artwork.
 *
 * Props
 * ─────
 * card     {object|null}  card from cards.json (null hides the overlay)
 * player   {object}       the card owner's { ep, ap, stats, statusEffects } (for "you have N")
 * info     {object}       engine card info: game.cardInfo(card, side) — damage / block parts, notes, cost
 * onClose  {function}
 */
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import Tooltip from './Tooltip'
import { BonusLine, PartSentences } from './BonusLine'
import CardBonusBadge from './CardBonusBadge'
import { STAT_LABEL, STAT_INFO, thresholdBonus, keywordInfo } from '../data/rulesText'
import { costColour } from '../data/combatBonuses'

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
  stat:     [45, 668, 325, 97],
  damage:   [378, 668, 327, 97],
  // item cards
  epCost:   [15, 540, 140, 170],
  category: [208, 668, 332, 97],
  held:     [580, 540, 150, 170],
}

const TYPE_TEXT = 'Attacks are compared with the defender’s type: Enhanced +2 damage, Weakened -2, Neutral 0.'

function Tip({ title, children }) {
  return (
    <div>
      <div className="font-bold text-white mb-0.5">{title}</div>
      <div className="text-white/70 text-[11px] leading-snug">{children}</div>
    </div>
  )
}

function cap(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''
}

/** Status-effect lines that change this card's output (Burn, Frozen, Sleep …). */
function Notes({ notes }) {
  if (!notes?.length) return null
  return (
    <div className="mt-1 text-yellow-300 font-semibold">
      {notes.map((n, i) => <div key={i}>{n}</div>)}
    </div>
  )
}

function Zone({ rectXYWH, tip, side = 'right', maxW = 260, keyword = false }) {
  return (
    <Tooltip content={tip} side={side} maxW={maxW}>
      <div
        style={{ ...rect(rectXYWH), cursor: 'help' }}
        className={keyword ? 'rounded-sm hover:bg-white/15 hover:outline hover:outline-2 hover:outline-white/70' : ''}
      />
    </Tooltip>
  )
}

export default function CardOverlay({ card, player = {}, info, onClose }) {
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
  // What the card does for its owner right now (damage / block breakdown, notes, real cost) comes
  // from the engine: game.cardInfo(card, side)
  const bonus = info ?? { kind: null, base: 0, parts: [], total: 0, notes: [], statKey: null }
  const cost = info?.cost ?? { base: card.apCost ?? card.epCost ?? 0, cost: card.apCost ?? card.epCost ?? 0, delta: 0, paralysed: false, discount: 0 }
  const paralysed = (statusEffects.paralysis ?? 0) > 0
  const statLabel = STAT_LABEL[bonus.statKey] ?? ''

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
                    AP cost <b>+ {card.extraAp ?? 1} extra AP</b>.
                    {paralysed && <b className="text-yellow-300"> You are Paralysed: +1 more AP.</b>}
                    <b className="text-cyan-300"> You have {ap} AP.</b>
                  </Tip>
                ) : (
                  <Tip title={<>{'AP Cost: '}<span style={{ color: costColour(cost) }}>{cost.cost}</span></>}>
                    AP is paid when you {isDefense ? 'use this defense move' : 'declare this attack'}.
                    {cost.paralysed && <b className="text-red-300"> You are Paralysed: +1 AP, so it costs {cost.cost} AP instead of {cost.base}.</b>}
                    {cost.discount > 0 && <b className="text-green-300"> An item makes this attack cost {cost.discount} less AP ({cost.base} → {cost.cost}).</b>}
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
                    Level {statVal}/6 (Bonus +{thresholdBonus(statVal)})
                  </b>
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
                  <Tip title={<>{'Defends: '}<BonusLine b={bonus} /></>}>
                    The base block value is subtracted from the incoming card damage
                    {bonus.parts.length > 0 && <PartSentences b={bonus} statLabel={statLabel} lead=", plus " />}.
                    Defense cards block card damage only and do not affect stat damage.
                    <Notes notes={bonus.notes} />
                  </Tip>
                ) : (
                  <Tip title={<>{'Damage: '}<BonusLine b={bonus} /></>}>
                    Base damage{' '}
                    {bonus.parts.length > 0
                      ? <PartSentences b={bonus} statLabel={statLabel} />
                      : '(no bonuses right now)'}.
                    {' '}Then typing (+2 / -2) is added and the opponent&apos;s matching stat and defense card are
                    subtracted. Dealing damage grants 1 EP.
                    <Notes notes={bonus.notes} />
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
                <Tip title={<>{'EP Cost: '}<span style={{ color: costColour(cost) }}>{cost.cost}</span></>}>
                  EP is paid when you use this item. Only 1 item can be used each turn.
                  {cost.delta !== 0 && (
                    <b className={cost.delta > 0 ? 'text-red-300' : 'text-green-300'}> It costs {cost.cost} EP instead of {cost.base}.</b>
                  )}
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

        {/* Live bonus badge beside the number printed in the Damage / Defends box */}
        {!isItem && <CardBonusBadge bonus={bonus} />}

        {/* One hotspot per colored keyword printed in the Effect box */}
        {(card.keywordSpots ?? []).flatMap((spot) => {
          const info = keywordInfo(spot.term, spot.kind)
          if (!info) return []
          return spot.rects.map((r, i) => (
            <Zone
              key={`${spot.term}-${i}`}
              rectXYWH={r}
              side="top"
              maxW={280}
              keyword
              tip={<Tip title={info.label}>{info.desc}</Tip>}
            />
          ))
        })}
      </div>
    </div>,
    document.body
  )
}
