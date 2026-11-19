/**
 * Unit Tests for Playable Pokémon Passives
 * Implements Section 10 of SPECS.md
 */

const Pokemon = require('../src/Pokemon');
const Player = require('../src/Player');
const Card = require('../src/Card');
const CombatEngine = require('../src/CombatEngine');
const {
  PokemonNames,
  Elements,
  CardTypes,
  MoveSubTypes,
  StatusEffects,
  StatTypes
} = require('../src/Constants');

describe('Section 10: Playable Pokémon Passives', () => {
  describe('Charizard (Blaze)', () => {
    let charizardPlayer;
    let opponentPlayer;
    let fireMove;
    let normalMove;

    beforeEach(() => {
      charizardPlayer = new Player({
        id: 'p1',
        name: 'Red',
        pokemon: new Pokemon({
          name: PokemonNames.CHARIZARD,
          startingHp: 20 // Max HP = 30, 1/4 of 30 is 7.5; or starting HP 20 / 4 = 5
        })
      });

      opponentPlayer = new Player({
        id: 'p2',
        name: 'Blue',
        pokemon: new Pokemon({
          name: PokemonNames.GENGAR,
          type: Elements.GHOST,
          stats: { [StatTypes.DEFENSE]: 0 }
        })
      });

      fireMove = new Card({
        id: 'move_flamethrower',
        name: 'Flamethrower',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        element: Elements.FIRE,
        baseDamage: 5,
        apCost: 1
      });

      normalMove = new Card({
        id: 'move_slash',
        name: 'Slash',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        element: Elements.NORMAL,
        baseDamage: 5,
        apCost: 1
      });

      charizardPlayer.mat.attackMoves.push(fireMove, normalMove);
    });

    test('Blaze does NOT activate above 1/4 HP', () => {
      charizardPlayer.pokemon.hp = 15;
      expect(charizardPlayer.pokemon.isBlazeActive()).toBe(false);

      const result = CombatEngine.executeAttack({
        attackerPlayer: charizardPlayer,
        defenderPlayer: opponentPlayer,
        attackCard: fireMove
      });

      expect(result.blazeBonus).toBe(0);
      expect(result.finalDamage).toBe(5);
    });

    test('Blaze threshold is 1/4 of STARTING HP (5), not of the max HP cap', () => {
      charizardPlayer.pokemon.hp = 6;
      expect(charizardPlayer.pokemon.isBlazeActive()).toBe(false);
      charizardPlayer.pokemon.hp = 5;
      expect(charizardPlayer.pokemon.isBlazeActive()).toBe(true);
      charizardPlayer.pokemon.hp = 1;
      expect(charizardPlayer.pokemon.isBlazeActive()).toBe(true);
    });

    test('Blaze activates when at or below 1/4 health, granting +2 damage to Fire moves', () => {
      charizardPlayer.pokemon.hp = 5; // <= 20 / 4
      expect(charizardPlayer.pokemon.isBlazeActive()).toBe(true);

      const result = CombatEngine.executeAttack({
        attackerPlayer: charizardPlayer,
        defenderPlayer: opponentPlayer,
        attackCard: fireMove
      });

      expect(result.blazeBonus).toBe(2);
      expect(result.finalDamage).toBe(7); // Base 5 + Blaze 2 = 7
    });

    test('Blaze does NOT grant bonus damage to non-Fire type moves', () => {
      charizardPlayer.pokemon.hp = 5;
      expect(charizardPlayer.pokemon.isBlazeActive()).toBe(true);

      const result = CombatEngine.executeAttack({
        attackerPlayer: charizardPlayer,
        defenderPlayer: opponentPlayer,
        attackCard: normalMove
      });

      expect(result.blazeBonus).toBe(0);
      expect(result.finalDamage).toBe(5);
    });
  });

  describe('Gengar (Cursed Body)', () => {
    test('When attacked, opponent cannot use the same attack move two turns in a row', () => {
      const gengarPlayer = new Player({
        id: 'p2',
        name: 'Morty',
        pokemon: new Pokemon({ name: PokemonNames.GENGAR })
      });

      const attackerPlayer = new Player({
        id: 'p1',
        name: 'Ash',
        pokemon: new Pokemon({ name: PokemonNames.CHARIZARD })
      });

      const moveA = new Card({
        id: 'move_a',
        name: 'Move A',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 4,
        apCost: 1
      });
      const moveB = new Card({
        id: 'move_b',
        name: 'Move B',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 4,
        apCost: 1
      });

      attackerPlayer.mat.attackMoves.push(moveA, moveB);

      // Turn 1: Attack Gengar with Move A
      CombatEngine.executeAttack({
        attackerPlayer,
        defenderPlayer: gengarPlayer,
        attackCard: moveA
      });

      // Cursed Body should curse moveA on attacker
      expect(attackerPlayer.pokemon.cursedMoveId).toBe('move_a');

      // Next turn: Attacking with Move A is blocked
      expect(() =>
        CombatEngine.executeAttack({
          attackerPlayer,
          defenderPlayer: gengarPlayer,
          attackCard: moveA
        })
      ).toThrow(/cursed body prevents using move a this turn/i);

      // Attacking with Move B is allowed
      expect(() =>
        CombatEngine.executeAttack({
          attackerPlayer,
          defenderPlayer: gengarPlayer,
          attackCard: moveB
        })
      ).not.toThrow();
    });
  });

  describe('Pikachu (Lightning Rod)', () => {
    test('When using 3 Electric moves in a row, Special Attack increases by 4 points for 4th attack', () => {
      const pikachuPlayer = new Player({
        id: 'p1',
        name: 'Ash',
        pokemon: new Pokemon({
          name: PokemonNames.PIKACHU,
          stats: { [StatTypes.SPECIAL_ATTACK]: 0 } // Base Sp Atk 0 (bonus +0)
        })
      });

      const defender = new Player({
        id: 'p2',
        name: 'Gary',
        pokemon: new Pokemon({
          name: PokemonNames.CHARIZARD,
          stats: { [StatTypes.SPECIAL_DEFENSE]: 0 }
        })
      });

      const electricMove = new Card({
        id: 'move_thunderbolt',
        name: 'Thunderbolt',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.SPECIAL_ATTACK,
        element: Elements.ELECTRIC,
        baseDamage: 5,
        apCost: 1
      });
      pikachuPlayer.mat.attackMoves.push(electricMove);

      // Execute 3 Electric attacks in a row
      for (let i = 1; i <= 3; i++) {
        CombatEngine.executeAttack({
          attackerPlayer: pikachuPlayer,
          defenderPlayer: defender,
          attackCard: electricMove
        });
      }

      // Lightning rod is now armed
      expect(pikachuPlayer.pokemon.lightningRodActive).toBe(true);

      // 4th attack: gets +4 stat increase (which at threshold 4 gives +2 bonus)
      const result4 = CombatEngine.executeAttack({
        attackerPlayer: pikachuPlayer,
        defenderPlayer: defender,
        attackCard: electricMove
      });

      // SpAtk increased to 4 (threshold bonus +2)
      expect(result4.statModifier).toBe(2);

      // Bonus is consumed, rod resets
      expect(pikachuPlayer.pokemon.lightningRodActive).toBe(false);
      expect(pikachuPlayer.pokemon.consecutiveElectricMoves).toBe(1);
    });

    test('Using a non-Electric move breaks the streak', () => {
      const pikachu = new Pokemon({ name: PokemonNames.PIKACHU });

      const electricMove = new Card({
        id: 'm1',
        name: 'Sparks',
        type: CardTypes.ATTACK_MOVE,
        element: Elements.ELECTRIC
      });
      const normalMove = new Card({
        id: 'm2',
        name: 'Tackle',
        type: CardTypes.ATTACK_MOVE,
        element: Elements.NORMAL
      });

      pikachu.recordMoveForLightningRod(electricMove);
      pikachu.recordMoveForLightningRod(electricMove);
      expect(pikachu.consecutiveElectricMoves).toBe(2);

      pikachu.recordMoveForLightningRod(normalMove);
      expect(pikachu.consecutiveElectricMoves).toBe(0);
      expect(pikachu.lightningRodActive).toBe(false);
    });
  });

  describe('Umbreon (Synchronize)', () => {
    let umbreonPlayer;
    let attackerPlayer;
    let poisonAttack;

    beforeEach(() => {
      umbreonPlayer = new Player({
        id: 'p1',
        name: 'Karen',
        pokemon: new Pokemon({
          name: PokemonNames.UMBREON,
          type: Elements.DARK
        })
      });

      attackerPlayer = new Player({
        id: 'p2',
        name: 'Koga',
        pokemon: new Pokemon({
          name: PokemonNames.GENGAR,
          type: Elements.POISON
        }),
        startingEp: 5
      });

      poisonAttack = new Card({
        id: 'move_poison_jab',
        name: 'Poison Jab',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 4,
        apCost: 1,
        effects: { inflictStatus: StatusEffects.POISON }
      });
      attackerPlayer.mat.attackMoves.push(poisonAttack);
    });

    test('Reflects inflicted status back to opponent if they do not pay 3 EP', () => {
      CombatEngine.executeAttack({
        attackerPlayer,
        defenderPlayer: umbreonPlayer,
        attackCard: poisonAttack,
        options: { payUmbreonSynchronizeCost: false }
      });

      // Both Umbreon and attacker received Poison
      expect(umbreonPlayer.pokemon.hasStatusEffect(StatusEffects.POISON)).toBe(true);
      expect(attackerPlayer.pokemon.hasStatusEffect(StatusEffects.POISON)).toBe(true);
    });

    test('Opponent avoids receiving status if they pay 3 EP', () => {
      expect(attackerPlayer.ep).toBe(5);

      CombatEngine.executeAttack({
        attackerPlayer,
        defenderPlayer: umbreonPlayer,
        attackCard: poisonAttack,
        options: { payUmbreonSynchronizeCost: true }
      });

      // Umbreon is poisoned, but attacker paid 3 EP to negate the reflection
      expect(umbreonPlayer.pokemon.hasStatusEffect(StatusEffects.POISON)).toBe(true);
      expect(attackerPlayer.pokemon.hasStatusEffect(StatusEffects.POISON)).toBe(false);
      // Started at 5 EP, paid 3 EP, gained 1 EP for dealing damage -> 3 EP
      expect(attackerPlayer.ep).toBe(3);
    });
  });
});
