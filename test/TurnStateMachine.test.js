/**
 * Unit Tests for Turn Structure State Machine
 * Implements Section 4 of SPECS.md
 */

const GameState = require('../src/GameState');
const Player = require('../src/Player');
const Pokemon = require('../src/Pokemon');
const Card = require('../src/Card');
const {
  Phases,
  Rules,
  PokemonNames,
  CardTypes,
  MoveSubTypes,
  StatusEffects
} = require('../src/Constants');

describe('Section 4: Turn Structure State Machine', () => {
  let player1;
  let player2;
  let game;

  beforeEach(() => {
    player1 = new Player({
      id: 'p1',
      name: 'Ash',
      pokemon: new Pokemon({ name: PokemonNames.CHARIZARD })
    });
    player2 = new Player({
      id: 'p2',
      name: 'Gary',
      pokemon: new Pokemon({ name: PokemonNames.GENGAR })
    });
    game = new GameState({ player1, player2 });
  });

  describe('Phase Progression & Order', () => {
    test('Game initializes in SETUP phase and transitions to UPKEEP then MAIN', () => {
      expect(game.phase).toBe(Phases.SETUP);
      game.startSetup();
      expect(player1.hand.length).toBe(Rules.STARTING_HAND_SIZE);
      expect(player2.hand.length).toBe(Rules.STARTING_HAND_SIZE);

      game.finishSetup();
      // startTurn runs Upkeep and automatically transitions to MAIN
      expect(game.phase).toBe(Phases.MAIN);
    });

    test('Strict phase order is enforced: MAIN -> ATTACK -> TURN_END', () => {
      game.phase = Phases.MAIN;

      // Cannot attack while in MAIN phase without entering ATTACK phase
      expect(() =>
        game.performAttack({ attackCard: {} })
      ).toThrow(/can only be performed during attack phase/i);

      game.enterAttackPhase();
      expect(game.phase).toBe(Phases.ATTACK);

      // Skip attack transitions to TURN_END
      game.skipAttack();
      expect(game.phase).toBe(Phases.TURN_END);
    });
  });

  describe('Upkeep Phase Resolution', () => {
    beforeEach(() => {
      game.phase = Phases.UPKEEP;
      player1.ep = 0;
      player1.ap = 0;
    });

    test('Upkeep phase grants 3 EP and 2 AP to active player', () => {
      game.resolveUpkeepPhase();
      expect(player1.ep).toBe(Rules.UPKEEP_EP_GAIN);
      expect(player1.ap).toBe(Rules.UPKEEP_AP_GAIN);
    });

    test('Upkeep phase draws 1 card for active player', () => {
      const initialHandCount = player1.hand.length;
      game.resolveUpkeepPhase();
      expect(player1.hand.length).toBe(initialHandCount + 1);
    });

    test('Upkeep resolves active status damage before resource gain', () => {
      player1.pokemon.addStatusEffect(StatusEffects.BLEED);
      player1.pokemon.addStatusEffect(StatusEffects.POISON);

      const hpBefore = player1.pokemon.hp;
      game.resolveUpkeepPhase();

      // Bleed (1) + Poison (1) = 2 damage
      expect(player1.pokemon.hp).toBe(hpBefore - 2);
      expect(player1.ep).toBe(Rules.UPKEEP_EP_GAIN);
      expect(player1.ap).toBe(Rules.UPKEEP_AP_GAIN);
    });
  });

  describe('Main Phase Actions & Limits', () => {
    beforeEach(() => {
      game.phase = Phases.MAIN;
      player1.ep = 10;
      player1.ap = 10;
    });

    test('Only 1 item can be used per turn', () => {
      const item1 = new Card({ id: 'item_1', name: 'Potion', type: CardTypes.ITEM });
      const item2 = new Card({ id: 'item_2', name: 'Ether', type: CardTypes.ITEM });
      player1.hand.push(item1, item2);

      player1.useItem('item_1');
      expect(player1.itemsUsedThisTurn).toBe(1);

      // Attempting to use second item fails
      expect(() => player1.useItem('item_2')).toThrow(/only 1 item can be used each turn/i);
    });

    test('Draw extra card in Main Phase costs 3 EP', () => {
      const epBefore = player1.ep;
      player1.drawExtraCard();
      expect(player1.ep).toBe(epBefore - 3);
      expect(player1.hand.length).toBe(1);
    });

    test('Refine in Main Phase costs 5 EP and retains 1 of top 3 cards', () => {
      const epBefore = player1.ep;
      player1.refine(0);
      expect(player1.ep).toBe(epBefore - 5);
      expect(player1.hand.length).toBe(1);
    });
  });

  describe('Attacking & Turn End Transitions', () => {
    test('Only 1 attack may be performed per turn', () => {
      const attackCard = new Card({
        id: 'atk_1',
        name: 'Punch',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 4,
        apCost: 1
      });
      player1.mat.attackMoves.push(attackCard);

      game.phase = Phases.ATTACK;
      game.performAttack({ attackCard });
      expect(game.phase).toBe(Phases.TURN_END);

      // Attempting second attack fails
      game.phase = Phases.ATTACK;
      expect(() => game.performAttack({ attackCard })).toThrow(
        /only one attack can be performed per turn/i
      );
    });

    test('Ending turn switches active player and starts new upkeep', () => {
      expect(game.activePlayer).toBe(player1);

      game.phase = Phases.TURN_END;
      game.endTurn();

      // Now player 2 is active and has undergone upkeep
      expect(game.activePlayer).toBe(player2);
      expect(game.phase).toBe(Phases.MAIN);
      expect(game.turnNumber).toBe(2);
    });
  });
});
