/**
 * Unit Tests for Tokens
 * Implements Section 9 of SPECS.md
 */

const Pokemon = require('../src/Pokemon');
const Player = require('../src/Player');
const Card = require('../src/Card');
const CombatEngine = require('../src/CombatEngine');
const GameState = require('../src/GameState');
const {
  Tokens,
  PokemonNames,
  CardTypes,
  MoveSubTypes,
  StatTypes
} = require('../src/Constants');

describe('Section 9: Tokens', () => {
  let player1;
  let player2;
  let attackCard;
  let defenseCard;

  beforeEach(() => {
    player1 = new Player({
      id: 'p1',
      name: 'Ash',
      pokemon: new Pokemon({
        name: PokemonNames.CHARIZARD,
        stats: { [StatTypes.ATTACK]: 0, [StatTypes.DEFENSE]: 0 }
      })
    });

    player2 = new Player({
      id: 'p2',
      name: 'Gary',
      pokemon: new Pokemon({
        name: PokemonNames.GENGAR,
        stats: { [StatTypes.ATTACK]: 0, [StatTypes.DEFENSE]: 0 }
      })
    });

    attackCard = new Card({
      id: 'atk_scratch',
      name: 'Scratch',
      type: CardTypes.ATTACK_MOVE,
      subType: MoveSubTypes.ATTACK,
      baseDamage: 5,
      apCost: 1
    });
    player1.mat.attackMoves.push(attackCard);

    defenseCard = new Card({
      id: 'def_guard',
      name: 'Guard',
      type: CardTypes.DEFENSE_MOVE,
      subType: MoveSubTypes.DEFENSE,
      baseBlock: 2,
      apCost: 1
    });
    player2.mat.defenseMoves.push(defenseCard);
  });

  describe('Combat Tokens (Attack Boost & Drain)', () => {
    test('Attack Boost adds 1 additional damage to next attack, then discards', () => {
      player1.pokemon.addToken(Tokens.ATTACK_BOOST);
      expect(player1.pokemon.hasToken(Tokens.ATTACK_BOOST)).toBe(true);

      const result = CombatEngine.executeAttack({
        attackerPlayer: player1,
        defenderPlayer: player2,
        attackCard
      });

      // Base 5 + Boost 1 = 6 damage
      expect(result.attackTokenModifier).toBe(1);
      expect(result.finalDamage).toBe(6);
      // Discarded after use
      expect(player1.pokemon.hasToken(Tokens.ATTACK_BOOST)).toBe(false);
    });

    test('Attack Drain subtracts 1 damage from next attack, then discards', () => {
      player1.pokemon.addToken(Tokens.ATTACK_DRAIN);

      const result = CombatEngine.executeAttack({
        attackerPlayer: player1,
        defenderPlayer: player2,
        attackCard
      });

      // Base 5 - Drain 1 = 4 damage
      expect(result.attackTokenModifier).toBe(-1);
      expect(result.finalDamage).toBe(4);
      expect(player1.pokemon.hasToken(Tokens.ATTACK_DRAIN)).toBe(false);
    });
  });

  describe('Combat Tokens (Defense Boost & Drain)', () => {
    test('Defense Boost blocks 1 additional damage on next defense, then discards', () => {
      player2.pokemon.addToken(Tokens.DEFENSE_BOOST);

      const result = CombatEngine.executeAttack({
        attackerPlayer: player1,
        defenderPlayer: player2,
        attackCard,
        defenseCard
      });

      // Base 5 damage, block is 2 (base) + 1 (boost) = 3 -> final damage 2
      expect(result.defenseTokenModifier).toBe(1);
      expect(result.blockValue).toBe(3);
      expect(result.finalDamage).toBe(2);
      expect(player2.pokemon.hasToken(Tokens.DEFENSE_BOOST)).toBe(false);
    });

    test('Defense Drain reduces block by 1 on next defense, then discards', () => {
      player2.pokemon.addToken(Tokens.DEFENSE_DRAIN);

      const result = CombatEngine.executeAttack({
        attackerPlayer: player1,
        defenderPlayer: player2,
        attackCard,
        defenseCard
      });

      // Base 5 damage, block is 2 (base) - 1 (drain) = 1 -> final damage 4
      expect(result.defenseTokenModifier).toBe(-1);
      expect(result.blockValue).toBe(1);
      expect(result.finalDamage).toBe(4);
      expect(player2.pokemon.hasToken(Tokens.DEFENSE_DRAIN)).toBe(false);
    });
  });

  describe('Upkeep Tokens (EP Boost / Drain & AP Boost / Drain)', () => {
    let game;
    beforeEach(() => {
      game = new GameState({ player1, player2 });
      player1.ep = 0;
      player1.ap = 0;
      game.phase = 'UPKEEP';
    });

    test('EP Boost grants 2 additional EP during upkeep, then discards', () => {
      player1.pokemon.addToken(Tokens.EP_BOOST);

      game.resolveUpkeepPhase();

      // Normal 3 EP + Boost 2 EP = 5 EP
      expect(player1.ep).toBe(5);
      expect(player1.pokemon.hasToken(Tokens.EP_BOOST)).toBe(false);
    });

    test('EP Drain reduces EP gain by 1 during upkeep, then discards', () => {
      player1.pokemon.addToken(Tokens.EP_DRAIN);

      game.resolveUpkeepPhase();

      // Normal 3 EP - Drain 1 EP = 2 EP
      expect(player1.ep).toBe(2);
      expect(player1.pokemon.hasToken(Tokens.EP_DRAIN)).toBe(false);
    });

    test('AP Boost grants 2 additional AP during upkeep, then discards', () => {
      player1.pokemon.addToken(Tokens.AP_BOOST);

      game.resolveUpkeepPhase();

      // Normal 2 AP + Boost 2 AP = 4 AP
      expect(player1.ap).toBe(4);
      expect(player1.pokemon.hasToken(Tokens.AP_BOOST)).toBe(false);
    });

    test('AP Drain reduces AP gain by 1 during upkeep, then discards', () => {
      player1.pokemon.addToken(Tokens.AP_DRAIN);

      game.resolveUpkeepPhase();

      // Normal 2 AP - Drain 1 AP = 1 AP
      expect(player1.ap).toBe(1);
      expect(player1.pokemon.hasToken(Tokens.AP_DRAIN)).toBe(false);
    });
  });
});
