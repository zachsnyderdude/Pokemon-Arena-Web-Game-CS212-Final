/**
 * Unit Tests for Game State & Initialization
 * Implements Section 1 of SPECS.md
 */

const GameState = require('../src/GameState');
const Player = require('../src/Player');
const Pokemon = require('../src/Pokemon');
const Card = require('../src/Card');
const {
  Phases,
  Rules,
  PokemonNames,
  Elements,
  CardTypes,
  MoveSubTypes
} = require('../src/Constants');

describe('Section 1: Game State & Initialization', () => {
  let player1;
  let player2;
  let game;

  beforeEach(() => {
    player1 = new Player({
      id: 'p1',
      name: 'Red',
      pokemon: new Pokemon({
        name: PokemonNames.CHARIZARD,
        type: Elements.FIRE,
        startingHp: 20
      })
    });

    player2 = new Player({
      id: 'p2',
      name: 'Blue',
      pokemon: new Pokemon({
        name: PokemonNames.GENGAR,
        type: Elements.GHOST,
        startingHp: 20
      })
    });

    game = new GameState({ player1, player2 });
  });

  describe('Starting State & Constraints', () => {
    test('Players begin with 20 HP, 5 EP, and 5 AP', () => {
      expect(player1.pokemon.hp).toBe(20);
      expect(player1.ep).toBe(5);
      expect(player1.ap).toBe(5);

      expect(player2.pokemon.hp).toBe(20);
      expect(player2.ep).toBe(5);
      expect(player2.ap).toBe(5);
    });

    test('Max HP constraint: Maximum HP is Starting HP + 10 (cap of 30)', () => {
      expect(player1.pokemon.maxHp).toBe(30);
      expect(player2.pokemon.maxHp).toBe(30);

      // Healing cannot exceed cap of 30
      player1.pokemon.heal(50);
      expect(player1.pokemon.hp).toBe(30);
    });
  });

  describe('Setup Phase Operations', () => {
    test('Setup phase draws 5 cards for each player', () => {
      expect(player1.hand.length).toBe(0);
      expect(player2.hand.length).toBe(0);

      game.startSetup();

      expect(player1.hand.length).toBe(5);
      expect(player2.hand.length).toBe(5);
    });

    test('Players may place 1 attack move and 1 defense move for free during Setup phase', () => {
      game.startSetup();

      const attackCard = new Card({
        id: 'atk_free',
        name: 'Fire Blast',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK
      });
      const defenseCard = new Card({
        id: 'def_free',
        name: 'Iron Defense',
        type: CardTypes.DEFENSE_MOVE,
        subType: MoveSubTypes.DEFENSE
      });

      player1.hand.push(attackCard, defenseCard);
      const epBefore = player1.ep;
      const apBefore = player1.ap;

      // Free placements
      game.setupPlaceMove(player1, attackCard);
      game.setupPlaceMove(player1, defenseCard);

      expect(player1.mat.attackMoves).toContain(attackCard);
      expect(player1.mat.defenseMoves).toContain(defenseCard);
      // Cost 0 EP and did not change regular counters
      expect(player1.ep).toBe(epBefore);
      expect(player1.ap).toBe(apBefore);
    });

    test('Cannot use free setup placement once outside SETUP phase', () => {
      game.startSetup();
      game.finishSetup(); // transitions to UPKEEP then MAIN
      expect(game.phase).toBe(Phases.MAIN);

      const move = new Card({
        id: 'atk_test',
        name: 'Test',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK
      });
      player1.hand.push(move);

      expect(() => game.setupPlaceMove(player1, move)).toThrow(
        /can only do free setup placement during setup phase/i
      );
    });
  });

  describe('Win & Loss Conditions', () => {
    test('Player loses when their Pokemon HP reaches 0', () => {
      expect(game.winner).toBeNull();

      // Reduce player2 Pokemon HP to 0
      player2.pokemon.takeDamage(20);
      expect(player2.pokemon.isFainted()).toBe(true);

      const winner = game.checkVictoryCondition();
      expect(winner).toBe(player1);
      expect(game.winner).toBe(player1);
    });

    test('Attacking until opponent HP reaches 0 declares active player the winner', () => {
      game.phase = Phases.ATTACK;
      const powerfulAttack = new Card({
        id: 'nuke',
        name: 'Hyper Beam',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK,
        baseDamage: 25,
        apCost: 1
      });
      player1.mat.attackMoves.push(powerfulAttack);

      game.performAttack({ attackCard: powerfulAttack });

      expect(player2.pokemon.hp).toBe(0);
      expect(player2.pokemon.isFainted()).toBe(true);
      expect(game.winner).toBe(player1);
    });
  });
});
