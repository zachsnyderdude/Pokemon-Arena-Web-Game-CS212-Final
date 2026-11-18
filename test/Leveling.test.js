/**
 * Unit Tests for Leveling System
 * Implements Section 7 of SPECS.md
 */

const Pokemon = require('../src/Pokemon');
const Player = require('../src/Player');
const Card = require('../src/Card');
const {
  Rules,
  PokemonNames,
  StatTypes,
  CardTypes,
  StatusEffects
} = require('../src/Constants');

describe('Section 7: Leveling System', () => {
  let pokemon;
  let player;

  beforeEach(() => {
    pokemon = new Pokemon({
      name: PokemonNames.CHARIZARD,
      startingHp: 20
    });
    player = new Player({
      id: 'p1',
      name: 'Ash',
      pokemon,
      startingEp: 50,
      startingAp: 50
    });
  });

  describe('Starting Level & Cap', () => {
    test('Pokemon starts at Level 0', () => {
      expect(pokemon.level).toBe(0);
    });

    test('Pokemon has max level cap of Level 8', () => {
      // Level up 8 times (distributing so no single stat exceeds 6)
      for (let lvl = 1; lvl <= 4; lvl++) {
        pokemon.levelUp([StatTypes.ATTACK, StatTypes.DEFENSE]);
      }
      for (let lvl = 5; lvl <= 8; lvl++) {
        pokemon.levelUp([StatTypes.SPECIAL_ATTACK]);
      }
      expect(pokemon.level).toBe(8);

      // Attempting to exceed Level 8 throws an error
      expect(() => pokemon.levelUp([StatTypes.SPECIAL_DEFENSE])).toThrow(
        /already at maximum level \(8\)/i
      );
    });
  });

  describe('Stat Points Allocation by Level', () => {
    test('Levels 1-4 grant exactly 2 stat points per level', () => {
      // Level 1
      pokemon.levelUp([StatTypes.ATTACK, StatTypes.SPECIAL_ATTACK]);
      expect(pokemon.level).toBe(1);
      expect(pokemon.getTotalStatPoints()).toBe(2);

      // Level 2
      pokemon.levelUp([StatTypes.DEFENSE, StatTypes.SPECIAL_DEFENSE]);
      expect(pokemon.level).toBe(2);
      expect(pokemon.getTotalStatPoints()).toBe(4);

      // Level 3
      pokemon.levelUp([StatTypes.ATTACK, StatTypes.DEFENSE]);
      expect(pokemon.level).toBe(3);
      expect(pokemon.getTotalStatPoints()).toBe(6);

      // Level 4
      pokemon.levelUp([StatTypes.ATTACK, StatTypes.DEFENSE]);
      expect(pokemon.level).toBe(4);
      expect(pokemon.getTotalStatPoints()).toBe(8);
    });

    test('Levels 5-8 grant exactly 1 stat point per level', () => {
      // Advance to level 4
      for (let i = 1; i <= 4; i++) {
        pokemon.levelUp([StatTypes.ATTACK, StatTypes.DEFENSE]);
      }
      expect(pokemon.level).toBe(4);
      expect(pokemon.getTotalStatPoints()).toBe(8);

      // Level 5
      pokemon.levelUp([StatTypes.SPECIAL_ATTACK]);
      expect(pokemon.level).toBe(5);
      expect(pokemon.getTotalStatPoints()).toBe(9);

      // Level 6
      pokemon.levelUp([StatTypes.SPECIAL_DEFENSE]);
      expect(pokemon.level).toBe(6);
      expect(pokemon.getTotalStatPoints()).toBe(10);

      // Level 7
      pokemon.levelUp([StatTypes.SPECIAL_ATTACK]);
      expect(pokemon.level).toBe(7);
      expect(pokemon.getTotalStatPoints()).toBe(11);

      // Level 8
      pokemon.levelUp([StatTypes.SPECIAL_DEFENSE]);
      expect(pokemon.level).toBe(8);
      expect(pokemon.getTotalStatPoints()).toBe(12);
    });

    test('Total stat points at max level is 12', () => {
      for (let i = 1; i <= 4; i++) {
        pokemon.levelUp([StatTypes.ATTACK, StatTypes.DEFENSE]);
      }
      for (let i = 5; i <= 8; i++) {
        pokemon.levelUp([StatTypes.SPECIAL_ATTACK]);
      }
      expect(pokemon.getTotalStatPoints()).toBe(12);
    });

    test('Each individual stat is capped at a maximum of 6', () => {
      // Allocate 6 points to Attack
      pokemon.levelUp([StatTypes.ATTACK, StatTypes.ATTACK]); // lvl 1 (Atk: 2)
      pokemon.levelUp([StatTypes.ATTACK, StatTypes.ATTACK]); // lvl 2 (Atk: 4)
      pokemon.levelUp([StatTypes.ATTACK, StatTypes.ATTACK]); // lvl 3 (Atk: 6)
      expect(pokemon.stats[StatTypes.ATTACK]).toBe(6);

      // Trying to add 7th point to Attack fails
      expect(() => pokemon.levelUp([StatTypes.ATTACK, StatTypes.DEFENSE])).toThrow(
        /cannot exceed cap of 6/i
      );
    });

    test('Fails if wrong number of stat allocations is provided', () => {
      // Level 1 needs 2 stat points, provide 1
      expect(() => pokemon.levelUp([StatTypes.ATTACK])).toThrow(
        /requires exactly 2 stat point allocation/i
      );

      // Provide 3
      expect(() => pokemon.levelUp([StatTypes.ATTACK, StatTypes.DEFENSE, StatTypes.SPECIAL_ATTACK])).toThrow(
        /requires exactly 2 stat point allocation/i
      );
    });
  });

  describe('Level Up Benefits & Healing', () => {
    test('Level up heals 3 HP when damaged', () => {
      pokemon.takeDamage(10);
      expect(pokemon.hp).toBe(10);

      pokemon.levelUp([StatTypes.ATTACK, StatTypes.DEFENSE]);
      expect(pokemon.hp).toBe(13);
    });

    test('Level up healing cannot exceed max HP cap (30)', () => {
      expect(pokemon.hp).toBe(20);
      expect(pokemon.maxHp).toBe(30);

      // Level up at 29 HP
      pokemon.hp = 29;
      pokemon.levelUp([StatTypes.ATTACK, StatTypes.DEFENSE]);
      expect(pokemon.hp).toBe(30);
    });

    test('Level up healing does not heal if Pokemon has Poison status', () => {
      pokemon.takeDamage(10); // HP = 10
      pokemon.addStatusEffect(StatusEffects.POISON);

      pokemon.levelUp([StatTypes.ATTACK, StatTypes.DEFENSE]);
      expect(pokemon.hp).toBe(10); // Blocked by poison
    });
  });

  describe('Level Up Resource Costs', () => {
    test('Standard level up spends EP and 5 AP', () => {
      player.ep = 10;
      player.ap = 10;

      player.levelUpPokemon([StatTypes.ATTACK, StatTypes.DEFENSE], 2);
      expect(player.ep).toBe(8);
      expect(player.ap).toBe(5);
    });

    test('Throws error if player lacks required AP for level up', () => {
      player.ap = 4; // Needs 5
      expect(() => player.levelUpPokemon([StatTypes.ATTACK, StatTypes.DEFENSE], 1)).toThrow(
        /not enough ap to level up/i
      );
    });

    test('Standard level up costs 5 EP and 5 AP', () => {
      player.ep = 6;
      player.ap = 6;
      player.levelUpPokemon([StatTypes.ATTACK, StatTypes.DEFENSE]);
      expect(player.ep).toBe(1);
      expect(player.ap).toBe(1);
      expect(player.pokemon.level).toBe(1);
    });

    test('Standard level up fails with 4 EP', () => {
      player.ep = 4;
      player.ap = 10;
      expect(() => player.levelUpPokemon([StatTypes.ATTACK, StatTypes.DEFENSE])).toThrow(/not enough ep/i);
    });

    test('Rare Candy overrides cost to exactly 3 EP and 3 AP', () => {
      player.ep = 4;
      player.ap = 4;

      const rareCandy = new Card({
        id: 'item_rare_candy',
        name: 'Rare Candy',
        type: CardTypes.ITEM,
        effects: { isRareCandy: true }
      });

      player.hand.push(rareCandy);
      player.useItem('item_rare_candy', {
        statAllocations: [StatTypes.ATTACK, StatTypes.DEFENSE]
      });

      expect(player.ep).toBe(1);
      expect(player.ap).toBe(1);
      expect(player.pokemon.level).toBe(1);
    });
  });
});
