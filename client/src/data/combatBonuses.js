/**
 * combatBonuses.js
 *
 * Works out the extra damage / block a card gets from its owner's stats and
 * passive, so the UI can show "3 +2 +2". Mirrors src/CombatEngine.js:
 *   • Stat bonus  – threshold bonus of the matching stat (SPECS section 5).
 *       Atk card → Attack, Sp Atk card → Sp Atk, Defense card → Defense,
 *       Sp Def card → Sp Def. Burn removes the attacker's stat bonuses.
 *   • Blaze       – Charizard at or below 1/4 of max HP: Fire attacks +2.
 *   • Lightning Rod – Pikachu's 4th attack after 3 Electric moves in a row:
 *       Sp Atk +4 (stat is capped at 6 before the threshold is applied).
 *
 * The bonus is the owner's own; the opponent's matching stat is subtracted
 * from it when the attack actually resolves.
 */
import { thresholdBonus } from './rulesText'

export const BLAZE_BONUS = 2
export const LIGHTNING_ROD_BONUS = 4
const MAX_STAT = 6

/** Blaze: at or below 1/4 of the Pokémon's max HP (src/Pokemon.js isBlazeActive). */
export const isBlazeActive = (pokemonId, hp, maxHp) =>
  pokemonId === 'charizard' && hp <= maxHp / 4

/**
 * @param {object} card   card from cards.json
 * @param {object} owner  { pokemonId, hp, maxHp, stats, statusEffects, lightningRodActive }
 * @returns {{ kind, base, stat, statKey, statValue, blaze, lightning, burned, total }}
 *   kind: 'damage' | 'block' | null
 */
export function cardBonuses(card, owner = {}) {
  const none = { kind: null, base: 0, stat: 0, statKey: null, statValue: 0, blaze: 0, lightning: 0, burned: false, total: 0 }
  if (!card) return none

  const { pokemonId, hp = 0, maxHp = 30, stats = {}, statusEffects = {}, lightningRodActive = false } = owner
  const isAttack  = card.cardType === 'attack'  || card.cardType === 'specialAttack'
  const isDefense = card.cardType === 'defense' || card.cardType === 'specialDefense'
  if (!isAttack && !isDefense) return none

  const statKey = card.cardType            // attack | specialAttack | defense | specialDefense
  let statValue = stats[statKey] ?? 0

  let lightning = 0
  if (isAttack && statKey === 'specialAttack' && lightningRodActive && pokemonId === 'pikachu') {
    statValue = Math.min(MAX_STAT, statValue + LIGHTNING_ROD_BONUS)
    lightning = LIGHTNING_ROD_BONUS
  }

  const burned = isAttack && (statusEffects.burn ?? 0) > 0
  const stat   = burned ? 0 : thresholdBonus(Math.max(0, Math.min(MAX_STAT, statValue)))

  const base  = isAttack ? (card.baseDamage ?? 0) : (card.baseBlock ?? 0)
  const blaze = isAttack && card.typing === 'fire' && isBlazeActive(pokemonId, hp, maxHp) ? BLAZE_BONUS : 0

  // Cards that print no damage / block (status moves, Copy Cat) get no bonus.
  const counts = base > 0
  return {
    kind: isAttack ? 'damage' : 'block',
    base,
    stat:  counts ? stat  : 0,
    statKey,
    statValue,
    blaze: counts ? blaze : 0,
    lightning,
    burned,
    total: counts ? base + stat + blaze : base,
  }
}

/** Colours used everywhere a bonus is shown. */
export const BONUS_COLOUR = {
  stat:  '#4ade80',   // green  – from stat points (level-up buffs)
  blaze: '#fb923c',   // orange – Blaze passive
}
