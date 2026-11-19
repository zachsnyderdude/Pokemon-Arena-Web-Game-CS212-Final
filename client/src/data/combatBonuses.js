/**
 * combatBonuses.js
 *
 * Display helpers only. The numbers themselves (a card's damage / block breakdown, status notes
 * and real AP / EP cost) are worked out by the game engine: game.cardInfo(card, side) in
 * ../../src/CardInfo.js. This file just says what colour each kind of modifier is drawn in.
 *
 *   part.key  'stat'  – bonus from a stat (level-up buffs)       green
 *             'blaze' – Charizard's Blaze passive                orange
 *             'token' – Boost / Drain tokens                     blue
 *             'item'  – Held item (e.g. Lagging Tail)            purple
 *   any negative value is drawn red.
 */

export const BONUS_COLOUR = {
  stat:  '#4ade80',   // green  – from stat points (level-up buffs)
  blaze: '#fb923c',   // orange – Blaze passive
  token: '#38bdf8',   // blue   – Boost / Drain tokens
  item:  '#c084fc',   // purple – Held item
  minus: '#f87171',   // red    – any reduction
}

/** Colour for one part of a bonus line. Negative values are always red. */
export const partColour = (p) => (p.value < 0 ? BONUS_COLOUR.minus : (BONUS_COLOUR[p.key] ?? BONUS_COLOUR.stat))

/** Red when a cost went up, green when it went down, otherwise undefined (default colour). */
export const costColour = (info) => (info.delta > 0 ? BONUS_COLOUR.minus : info.delta < 0 ? BONUS_COLOUR.stat : undefined)
