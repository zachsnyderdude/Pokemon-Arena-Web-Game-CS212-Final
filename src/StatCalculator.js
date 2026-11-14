/**
 * Stat System & Threshold Calculator
 * Implements Section 5 of SPECS.md
 */

const { Rules, StatusEffects } = require('./Constants');

class StatCalculator {
  /**
   * Calculates the bonus for a given stat value using exact thresholds:
   * 0-1: +0
   * 2-3: +1
   * 4-5: +2
   * 6:   +4 (maximum)
   *
   * @param {number} statValue (0 to 6)
   * @returns {number} bonus
   */
  static getThresholdBonus(statValue) {
    if (statValue === undefined || statValue === null || isNaN(statValue)) {
      return 0;
    }
    const clamped = Math.max(Rules.MIN_STAT_VALUE, Math.min(Rules.MAX_STAT_VALUE, Math.floor(statValue)));
    if (clamped <= 1) return 0;
    if (clamped <= 3) return 1;
    if (clamped <= 5) return 2;
    return 4; // Exactly 6
  }

  /**
   * Calculates net stat modifier between attacker and defender.
   * - Attack (Atk) checks against opponent's Defense (Def)
   * - Special Attack (Sp Atk) checks against opponent's Special Defense (Sp Def)
   * - Maximum bonus applied by stats is +4 or -4
   * - If attacker has Burn status, attacker receives +0 from stats.
   * - Defense stat bonus helps block damage even if attacker has 0 bonus.
   *
   * @param {object} params
   * @param {string} params.moveSubType - 'ATTACK' or 'SPECIAL_ATTACK'
   * @param {object} params.attacker - Pokemon object or stats object
   * @param {object} params.defender - Pokemon object or stats object
   * @returns {number} net stat damage modifier (between -4 and +4)
   */
  static calculateNetStatModifier({ moveSubType, attacker, defender }) {
    let attackerStat = 0;
    let defenderStat = 0;

    const isSpecial = moveSubType === 'SPECIAL_ATTACK' || moveSubType === 'SPECIAL_DEFENSE';

    if (isSpecial) {
      attackerStat = attacker?.stats?.specialAttack ?? attacker?.specialAttack ?? 0;
      defenderStat = defender?.stats?.specialDefense ?? defender?.specialDefense ?? 0;
    } else {
      attackerStat = attacker?.stats?.attack ?? attacker?.attack ?? 0;
      defenderStat = defender?.stats?.defense ?? defender?.defense ?? 0;
    }

    // Check Burn on attacker: "the target cannot use bonuses from Stats"
    const attackerIsBurned = attacker?.hasStatusEffect 
      ? attacker.hasStatusEffect(StatusEffects.BURN) 
      : Boolean(attacker?.statusEffects?.includes(StatusEffects.BURN));

    const attackerBonus = attackerIsBurned ? 0 : this.getThresholdBonus(attackerStat);
    const defenderBonus = this.getThresholdBonus(defenderStat);

    // Attacker bonus minus defender bonus
    const net = attackerBonus - defenderBonus;

    // Clamped between -4 and +4
    return Math.max(-4, Math.min(4, net));
  }
}

module.exports = StatCalculator;
