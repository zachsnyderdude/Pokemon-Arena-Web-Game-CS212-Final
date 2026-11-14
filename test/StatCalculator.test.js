/**
 * Unit Tests for Stat System & Thresholds
 * Implements Section 5 of SPECS.md
 */

const StatCalculator = require('../src/StatCalculator');
const Pokemon = require('../src/Pokemon');
const { PokemonNames, Elements, StatTypes, StatusEffects } = require('../src/Constants');

describe('Section 5: Stat System & Thresholds', () => {
  describe('Stat Threshold Bonuses', () => {
    test('Threshold 0-1 grants +0 bonus', () => {
      expect(StatCalculator.getThresholdBonus(0)).toBe(0);
      expect(StatCalculator.getThresholdBonus(1)).toBe(0);
    });

    test('Threshold 2-3 grants +1 bonus', () => {
      expect(StatCalculator.getThresholdBonus(2)).toBe(1);
      expect(StatCalculator.getThresholdBonus(3)).toBe(1);
    });

    test('Threshold 4-5 grants +2 bonus', () => {
      expect(StatCalculator.getThresholdBonus(4)).toBe(2);
      expect(StatCalculator.getThresholdBonus(5)).toBe(2);
    });

    test('Threshold 6 grants +4 bonus (maximum)', () => {
      expect(StatCalculator.getThresholdBonus(6)).toBe(4);
    });

    test('Values are clamped between 0 and 6', () => {
      expect(StatCalculator.getThresholdBonus(-2)).toBe(0);
      expect(StatCalculator.getThresholdBonus(10)).toBe(4);
      expect(StatCalculator.getThresholdBonus(null)).toBe(0);
      expect(StatCalculator.getThresholdBonus(undefined)).toBe(0);
    });
  });

  describe('Stat Matchups & Net Modifiers', () => {
    test('Physical Attack move checks Atk vs Def', () => {
      const attacker = new Pokemon({
        name: PokemonNames.CHARIZARD,
        stats: { [StatTypes.ATTACK]: 4, [StatTypes.DEFENSE]: 0 } // +2 bonus
      });
      const defender = new Pokemon({
        name: PokemonNames.GENGAR,
        stats: { [StatTypes.ATTACK]: 0, [StatTypes.DEFENSE]: 2 } // +1 bonus
      });

      const net = StatCalculator.calculateNetStatModifier({
        moveSubType: 'ATTACK',
        attacker,
        defender
      });

      // 2 (attacker bonus) - 1 (defender bonus) = +1
      expect(net).toBe(1);
    });

    test('Special Attack move checks Sp Atk vs Sp Def', () => {
      const attacker = new Pokemon({
        name: PokemonNames.PIKACHU,
        stats: { [StatTypes.SPECIAL_ATTACK]: 6, [StatTypes.SPECIAL_DEFENSE]: 0 } // +4 bonus
      });
      const defender = new Pokemon({
        name: PokemonNames.UMBREON,
        stats: { [StatTypes.SPECIAL_ATTACK]: 0, [StatTypes.SPECIAL_DEFENSE]: 5 } // +2 bonus
      });

      const net = StatCalculator.calculateNetStatModifier({
        moveSubType: 'SPECIAL_ATTACK',
        attacker,
        defender
      });

      // 4 (attacker bonus) - 2 (defender bonus) = +2
      expect(net).toBe(2);
    });

    test('Stat limits: Maximum bonus applied by stats is clamped to +4 or -4', () => {
      const attackerMax = new Pokemon({
        stats: { [StatTypes.ATTACK]: 6, [StatTypes.DEFENSE]: 6 }
      });
      const defenderZero = new Pokemon({
        stats: { [StatTypes.ATTACK]: 0, [StatTypes.DEFENSE]: 0 }
      });

      const maxBonus = StatCalculator.calculateNetStatModifier({
        moveSubType: 'ATTACK',
        attacker: attackerMax,
        defender: defenderZero
      });
      expect(maxBonus).toBe(4);

      const minBonus = StatCalculator.calculateNetStatModifier({
        moveSubType: 'ATTACK',
        attacker: defenderZero,
        defender: attackerMax
      });
      expect(minBonus).toBe(-4);
    });

    test('Defense stat bonus helps block damage even if attacker has 0 attack stat', () => {
      const attacker = new Pokemon({
        stats: { [StatTypes.ATTACK]: 0, [StatTypes.DEFENSE]: 0 }
      });
      const defender = new Pokemon({
        stats: { [StatTypes.ATTACK]: 0, [StatTypes.DEFENSE]: 4 } // +2 block
      });

      const net = StatCalculator.calculateNetStatModifier({
        moveSubType: 'ATTACK',
        attacker,
        defender
      });

      // 0 - 2 = -2
      expect(net).toBe(-2);
    });

    test('Attacker with Burn status cannot use bonuses from Stats', () => {
      const attacker = new Pokemon({
        stats: { [StatTypes.ATTACK]: 6, [StatTypes.DEFENSE]: 0 }
      });
      attacker.addStatusEffect(StatusEffects.BURN);

      const defender = new Pokemon({
        stats: { [StatTypes.ATTACK]: 0, [StatTypes.DEFENSE]: 0 }
      });

      const net = StatCalculator.calculateNetStatModifier({
        moveSubType: 'ATTACK',
        attacker,
        defender
      });

      // Attacker bonus is negated by Burn (0), defender is 0 => net 0
      expect(net).toBe(0);
    });
  });
});
