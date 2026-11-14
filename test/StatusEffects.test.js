/**
 * Unit Tests for Status Effects
 * Implements Section 8 of SPECS.md
 */

const Pokemon = require('../src/Pokemon');
const Player = require('../src/Player');
const Card = require('../src/Card');
const CombatEngine = require('../src/CombatEngine');
const GameState = require('../src/GameState');
const {
  StatusEffects,
  Tokens,
  PokemonNames,
  Elements,
  CardTypes,
  MoveSubTypes,
  StatTypes
} = require('../src/Constants');

describe('Section 8: Status Effects', () => {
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
      pokemon
    });
  });

  describe('Bleed', () => {
    test('Bleed deals 1 damage during upkeep on initial infliction', () => {
      pokemon.addStatusEffect(StatusEffects.BLEED);
      expect(pokemon.getStatusStacks(StatusEffects.BLEED)).toBe(1);

      const damage = pokemon.resolveUpkeepStatusDamage();
      expect(damage).toBe(1);
      expect(pokemon.hp).toBe(19);
    });

    test('Bleed stacks up to 3, dealing additional damage per stack', () => {
      pokemon.addStatusEffect(StatusEffects.BLEED); // stack 1
      pokemon.addStatusEffect(StatusEffects.BLEED); // stack 2
      expect(pokemon.getStatusStacks(StatusEffects.BLEED)).toBe(2);

      let damage = pokemon.resolveUpkeepStatusDamage();
      expect(damage).toBe(2);
      expect(pokemon.hp).toBe(18);

      pokemon.addStatusEffect(StatusEffects.BLEED); // stack 3
      expect(pokemon.getStatusStacks(StatusEffects.BLEED)).toBe(3);
      damage = pokemon.resolveUpkeepStatusDamage();
      expect(damage).toBe(3);
      expect(pokemon.hp).toBe(15);

      // Attempting to stack past 3 does not exceed 3
      pokemon.addStatusEffect(StatusEffects.BLEED);
      expect(pokemon.getStatusStacks(StatusEffects.BLEED)).toBe(3);
    });
  });

  describe('Burn', () => {
    test('Burn deals 1 damage during upkeep', () => {
      pokemon.addStatusEffect(StatusEffects.BURN);
      const damage = pokemon.resolveUpkeepStatusDamage();
      expect(damage).toBe(1);
      expect(pokemon.hp).toBe(19);
    });

    test('Burn prevents attacker from using bonuses from Stats', () => {
      pokemon.stats[StatTypes.ATTACK] = 6; // Normally +4 bonus
      pokemon.addStatusEffect(StatusEffects.BURN);

      const defender = new Player({
        id: 'p2',
        name: 'Gary',
        pokemon: new Pokemon({
          name: PokemonNames.GENGAR,
          stats: { [StatTypes.DEFENSE]: 0 }
        })
      });

      const attackCard = new Card({
        id: 'atk_phys',
        name: 'Punch',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 5,
        apCost: 1
      });
      player.mat.attackMoves.push(attackCard);

      const result = CombatEngine.executeAttack({
        attackerPlayer: player,
        defenderPlayer: defender,
        attackCard
      });

      // Stat modifier must be 0 because Burn disables attacker's stat bonus
      expect(result.statModifier).toBe(0);
    });
  });

  describe('Paralysis', () => {
    test('Paralysis forces target to spend 1 additional AP to use attack moves', () => {
      pokemon.addStatusEffect(StatusEffects.PARALYSIS);
      player.ap = 2;

      const defender = new Player({
        id: 'p2',
        name: 'Gary',
        pokemon: new Pokemon({ name: PokemonNames.GENGAR })
      });

      // Card costs 2 AP normally; with Paralysis it costs 3 AP
      const attackCard = new Card({
        id: 'atk_move',
        name: 'Slam',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 5,
        apCost: 2
      });
      player.mat.attackMoves.push(attackCard);

      // Player only has 2 AP, so attack should fail
      expect(() =>
        CombatEngine.executeAttack({
          attackerPlayer: player,
          defenderPlayer: defender,
          attackCard
        })
      ).toThrow(/not enough ap to declare attack/i);

      // Give player 3 AP, now it succeeds and consumes all 3 AP
      player.ap = 3;
      CombatEngine.executeAttack({
        attackerPlayer: player,
        defenderPlayer: defender,
        attackCard
      });
      expect(player.ap).toBe(0);
    });

    test('Paralysis forces target to spend 1 additional AP to use defense moves', () => {
      const defender = new Player({
        id: 'p2',
        name: 'Gary',
        pokemon: new Pokemon({ name: PokemonNames.GENGAR }),
        startingAp: 1
      });
      defender.pokemon.addStatusEffect(StatusEffects.PARALYSIS);

      const attackCard = new Card({
        id: 'atk_move',
        name: 'Slam',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 5,
        apCost: 1
      });
      player.mat.attackMoves.push(attackCard);

      const defenseCard = new Card({
        id: 'def_move',
        name: 'Block',
        type: CardTypes.DEFENSE_MOVE,
        subType: MoveSubTypes.DEFENSE,
        baseBlock: 3,
        apCost: 1
      });
      defender.mat.defenseMoves.push(defenseCard);

      // Defense card costs 1 AP + 1 (Paralysis) = 2 AP. Defender only has 1 AP.
      expect(() =>
        CombatEngine.executeAttack({
          attackerPlayer: player,
          defenderPlayer: defender,
          attackCard,
          defenseCard
        })
      ).toThrow(/not enough ap to play defense card/i);

      // Give defender 2 AP, now it succeeds and costs 2 AP
      defender.ap = 2;
      CombatEngine.executeAttack({
        attackerPlayer: player,
        defenderPlayer: defender,
        attackCard,
        defenseCard
      });
      expect(defender.ap).toBe(0);
    });
  });

  describe('Frozen', () => {
    test('Frozen target gains 1 less EP during Upkeep phase', () => {
      pokemon.addStatusEffect(StatusEffects.FROZEN);
      player.ep = 0;
      player.ap = 0;

      const p2 = new Player({ id: 'p2', name: 'P2', pokemon: new Pokemon() });
      const game = new GameState({ player1: player, player2: p2 });
      game.phase = 'UPKEEP';

      game.resolveUpkeepPhase();

      // Base upkeep EP is 3, frozen reduces it by 1 -> 2 EP gained
      expect(player.ep).toBe(2);
    });

    test('Frozen target does not receive effects from Boost Tokens', () => {
      pokemon.addStatusEffect(StatusEffects.FROZEN);
      pokemon.addToken(Tokens.ATTACK_BOOST);

      const defender = new Player({
        id: 'p2',
        name: 'Gary',
        pokemon: new Pokemon({ name: PokemonNames.GENGAR })
      });

      const attackCard = new Card({
        id: 'atk_punch',
        name: 'Punch',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 5,
        apCost: 1
      });
      player.mat.attackMoves.push(attackCard);

      const result = CombatEngine.executeAttack({
        attackerPlayer: player,
        defenderPlayer: defender,
        attackCard
      });

      // Token was consumed, but boost modifier was 0 due to Frozen
      expect(result.attackTokenModifier).toBe(0);
      expect(pokemon.hasToken(Tokens.ATTACK_BOOST)).toBe(false);
    });
  });

  describe('Poison', () => {
    test('Poison deals 1 damage during upkeep', () => {
      pokemon.addStatusEffect(StatusEffects.POISON);
      const damage = pokemon.resolveUpkeepStatusDamage();
      expect(damage).toBe(1);
      expect(pokemon.hp).toBe(19);
    });

    test('Poison prevents target from gaining HP (blocks heals)', () => {
      pokemon.takeDamage(10); // HP = 10
      pokemon.addStatusEffect(StatusEffects.POISON);

      const healed = pokemon.heal(5);
      expect(healed).toBe(0);
      expect(pokemon.hp).toBe(10);
    });
  });

  describe('Confusion', () => {
    test('Confusion prevents target from using the same move twice in a row', () => {
      pokemon.addStatusEffect(StatusEffects.CONFUSION);

      const defender = new Player({
        id: 'p2',
        name: 'Gary',
        pokemon: new Pokemon({ name: PokemonNames.GENGAR })
      });

      const attackCard1 = new Card({
        id: 'atk_ember',
        name: 'Ember',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 3,
        apCost: 1
      });
      const attackCard2 = new Card({
        id: 'atk_scratch',
        name: 'Scratch',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 3,
        apCost: 1
      });

      player.mat.attackMoves.push(attackCard1, attackCard2);

      // First attack with Ember succeeds
      CombatEngine.executeAttack({
        attackerPlayer: player,
        defenderPlayer: defender,
        attackCard: attackCard1
      });

      // Second consecutive attack with Ember is blocked by Confusion
      expect(() =>
        CombatEngine.executeAttack({
          attackerPlayer: player,
          defenderPlayer: defender,
          attackCard: attackCard1
        })
      ).toThrow(/confusion prevents charizard from using the same move twice in a row/i);

      // Using a different move (Scratch) is permitted
      expect(() =>
        CombatEngine.executeAttack({
          attackerPlayer: player,
          defenderPlayer: defender,
          attackCard: attackCard2
        })
      ).not.toThrow();
    });
  });

  describe('Sleep', () => {
    test('Sleep prevents attacks from benefiting from Typing advantages', () => {
      // Fire is strong against Grass (+2 advantage)
      const fireCard = new Card({
        id: 'atk_flamethrower',
        name: 'Flamethrower',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        element: Elements.FIRE,
        baseDamage: 5,
        apCost: 1
      });
      player.mat.attackMoves.push(fireCard);

      const grassDefender = new Player({
        id: 'p2',
        name: 'Erika',
        pokemon: new Pokemon({
          name: 'Bulbasaur',
          type: Elements.GRASS,
          stats: { [StatTypes.DEFENSE]: 0 }
        })
      });

      // Asleep: Typing advantage is negated to 0
      pokemon.addStatusEffect(StatusEffects.SLEEP);

      const result = CombatEngine.executeAttack({
        attackerPlayer: player,
        defenderPlayer: grassDefender,
        attackCard: fireCard
      });

      expect(result.typingModifier).toBe(0);
      expect(result.finalDamage).toBe(5);
    });

    test('Awake Pokémon benefits from +2 typing advantage', () => {
      const fireCard = new Card({
        id: 'atk_flamethrower',
        name: 'Flamethrower',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        element: Elements.FIRE,
        baseDamage: 5,
        apCost: 1
      });
      player.mat.attackMoves.push(fireCard);

      const grassDefender = new Player({
        id: 'p2',
        name: 'Erika',
        pokemon: new Pokemon({
          name: 'Bulbasaur',
          type: Elements.GRASS,
          stats: { [StatTypes.DEFENSE]: 0 }
        })
      });

      // Not asleep: Typing advantage applies
      const result = CombatEngine.executeAttack({
        attackerPlayer: player,
        defenderPlayer: grassDefender,
        attackCard: fireCard
      });

      expect(result.typingModifier).toBe(2);
      expect(result.finalDamage).toBe(7);
    });
  });
});
