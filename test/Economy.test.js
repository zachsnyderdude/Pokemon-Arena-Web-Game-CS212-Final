/**
 * Unit Tests for Economy (EP & AP)
 * Implements Section 3 of SPECS.md
 */

const Player = require('../src/Player');
const Pokemon = require('../src/Pokemon');
const Card = require('../src/Card');
const CombatEngine = require('../src/CombatEngine');
const {
  Rules,
  PokemonNames,
  CardTypes,
  MoveSubTypes
} = require('../src/Constants');

describe('Section 3: Economy (EP & AP)', () => {
  let player;

  beforeEach(() => {
    player = new Player({
      id: 'p1',
      name: 'Ash',
      pokemon: new Pokemon({ name: PokemonNames.CHARIZARD })
    });
  });

  describe('Starting Resources', () => {
    test('Player starts with exactly 5 EP and 5 AP', () => {
      expect(player.ep).toBe(Rules.STARTING_EP);
      expect(player.ap).toBe(Rules.STARTING_AP);
    });
  });

  describe('Resource Exchange', () => {
    test('Can exchange AP to EP (1-to-1)', () => {
      const result = player.exchangeResources('AP', 'EP', 3);
      expect(result.ap).toBe(2);
      expect(result.ep).toBe(8);
      expect(player.resourcesExchangedThisTurn).toBe(3);
    });

    test('Can exchange EP to AP (1-to-1)', () => {
      const result = player.exchangeResources('EP', 'AP', 2);
      expect(result.ep).toBe(3);
      expect(result.ap).toBe(7);
      expect(player.resourcesExchangedThisTurn).toBe(2);
    });

    test('Cannot exchange more than 5 points in a single turn', () => {
      player.exchangeResources('EP', 'AP', 3);
      // Attempting to exchange 3 more exceeds 5
      expect(() => player.exchangeResources('EP', 'AP', 3)).toThrow(
        /cannot exchange more than 5 points per turn/i
      );
    });

    test('Exchange limits reset on new turn', () => {
      player.exchangeResources('EP', 'AP', 5);
      expect(player.resourcesExchangedThisTurn).toBe(5);

      player.resetTurnCounters();
      expect(player.resourcesExchangedThisTurn).toBe(0);

      // Should allow exchange again in the new turn
      expect(() => player.exchangeResources('AP', 'EP', 2)).not.toThrow();
    });

    test('Cannot exchange more resources than available', () => {
      player.ap = 2;
      expect(() => player.exchangeResources('AP', 'EP', 3)).toThrow(/not enough ap/i);
    });

    test('Cannot exchange negative or non-integer points', () => {
      expect(() => player.exchangeResources('AP', 'EP', -1)).toThrow(/positive integer/i);
      expect(() => player.exchangeResources('AP', 'EP', 2.5)).toThrow(/positive integer/i);
    });
  });

  describe('Passive Gains', () => {
    test('Placing a move grants 1 AP', () => {
      const move = new Card({
        id: 'atk_1',
        name: 'Tackle',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK
      });
      player.hand.push(move);
      const apBefore = player.ap;

      player.placeMove(move);
      expect(player.ap).toBe(apBefore + Rules.MOVE_PLACE_AP_GAIN);
    });

    test('Dealing damage grants 1 EP', () => {
      const defender = new Player({
        id: 'p2',
        name: 'Gary',
        pokemon: new Pokemon({ name: PokemonNames.GENGAR, startingHp: 20 })
      });

      const attackCard = new Card({
        id: 'atk_strike',
        name: 'Strike',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 5,
        apCost: 1
      });

      player.mat.attackMoves.push(attackCard);
      const epBefore = player.ep;

      const result = CombatEngine.executeAttack({
        attackerPlayer: player,
        defenderPlayer: defender,
        attackCard
      });

      expect(result.finalDamage).toBeGreaterThan(0);
      expect(player.ep).toBe(epBefore + Rules.DAMAGE_DEALT_EP_GAIN);
    });

    test('Dealing 0 damage does NOT grant EP', () => {
      const defender = new Player({
        id: 'p2',
        name: 'Gary',
        pokemon: new Pokemon({ name: PokemonNames.GENGAR, startingHp: 20 })
      });

      const attackCard = new Card({
        id: 'atk_weak',
        name: 'Weak Tap',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 1,
        apCost: 1
      });

      const defenseCard = new Card({
        id: 'def_iron',
        name: 'Iron Wall',
        type: CardTypes.DEFENSE_MOVE,
        subType: MoveSubTypes.DEFENSE,
        baseBlock: 10,
        apCost: 1
      });

      player.mat.attackMoves.push(attackCard);
      defender.mat.defenseMoves.push(defenseCard);
      const epBefore = player.ep;

      const result = CombatEngine.executeAttack({
        attackerPlayer: player,
        defenderPlayer: defender,
        attackCard,
        defenseCard
      });

      expect(result.finalDamage).toBe(0);
      expect(player.ep).toBe(epBefore);
    });
  });

  describe('Resource Costs & Expenditures', () => {
    test('Placing a move costs 2 EP', () => {
      const move = new Card({
        id: 'atk_1',
        name: 'Tackle',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK
      });
      player.hand.push(move);
      const epBefore = player.ep;
      player.placeMove(move);
      expect(player.ep).toBe(epBefore - Rules.MOVE_PLACE_EP_COST);
    });

    test('Drawing an extra card costs 3 EP', () => {
      const epBefore = player.ep;
      player.drawExtraCard();
      expect(player.ep).toBe(epBefore - Rules.EXTRA_CARD_EP_COST);
      expect(player.hand.length).toBe(1);
    });

    test('Refining deck costs 5 EP', () => {
      const epBefore = player.ep;
      player.refine(0);
      expect(player.ep).toBe(epBefore - Rules.REFINE_EP_COST);
      expect(player.hand.length).toBe(1);
    });

    test('Leveling up deducts EP and 5 AP', () => {
      player.ep = 10;
      player.ap = 10;
      // Level 0 -> 1 requires 1 EP + 5 AP
      player.levelUpPokemon(['attack', 'attack'], 1);
      expect(player.ep).toBe(9);
      expect(player.ap).toBe(5);
    });
  });
});
