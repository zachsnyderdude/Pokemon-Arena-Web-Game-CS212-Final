/**
 * Unit Tests for Deck & Mat Management
 * Implements Section 2 of SPECS.md
 */

const Deck = require('../src/Deck');
const Card = require('../src/Card');
const Player = require('../src/Player');
const Pokemon = require('../src/Pokemon');
const {
  CardTypes,
  MoveSubTypes,
  Elements,
  Rules,
  PokemonNames
} = require('../src/Constants');

describe('Section 2: Deck & Mat Management', () => {
  describe('Deck Composition & Properties', () => {
    test('Standard deck contains exactly 60 cards', () => {
      const deck = Deck.createStandardDeck(Elements.FIRE);
      expect(deck.count).toBe(60);
    });

    test('Standard deck contains exactly 20 Attack moves (10 Physical, 10 Special)', () => {
      const deck = Deck.createStandardDeck(Elements.FIRE);
      const attackMoves = deck.cards.filter(c => c.type === CardTypes.ATTACK_MOVE);
      expect(attackMoves.length).toBe(20);

      const physAtk = attackMoves.filter(c => c.subType === MoveSubTypes.ATTACK);
      const specAtk = attackMoves.filter(c => c.subType === MoveSubTypes.SPECIAL_ATTACK);
      expect(physAtk.length).toBe(10);
      expect(specAtk.length).toBe(10);
    });

    test('Standard deck contains exactly 12 Defense moves (6 Physical, 6 Special)', () => {
      const deck = Deck.createStandardDeck(Elements.FIRE);
      const defMoves = deck.cards.filter(c => c.type === CardTypes.DEFENSE_MOVE);
      expect(defMoves.length).toBe(12);

      const physDef = defMoves.filter(c => c.subType === MoveSubTypes.DEFENSE);
      const specDef = defMoves.filter(c => c.subType === MoveSubTypes.SPECIAL_DEFENSE);
      expect(physDef.length).toBe(6);
      expect(specDef.length).toBe(6);
    });

    test('Standard deck contains exactly 28 Item cards', () => {
      const deck = Deck.createStandardDeck(Elements.FIRE);
      const items = deck.cards.filter(c => c.type === CardTypes.ITEM);
      expect(items.length).toBe(28);
    });

    test('Deck draw pulls top card and decreases deck count', () => {
      const deck = Deck.createStandardDeck();
      const initialCount = deck.count;
      const card = deck.draw();
      expect(card).toBeDefined();
      expect(deck.count).toBe(initialCount - 1);
    });

    test('Deck Refresh: Reshuffles discard pile when deck runs out of cards', () => {
      const singleCardDeck = new Deck([
        new Card({ id: 'card_1', name: 'Card 1', type: CardTypes.ITEM })
      ]);
      const discardPile = [
        new Card({ id: 'card_2', name: 'Card 2', type: CardTypes.ITEM }),
        new Card({ id: 'card_3', name: 'Card 3', type: CardTypes.ITEM })
      ];

      // Draw first card (empties deck)
      const drawn1 = singleCardDeck.draw(discardPile);
      expect(drawn1.id).toBe('card_1');
      expect(singleCardDeck.isEmpty()).toBe(true);

      // Next draw should trigger reshuffle of discardPile
      const drawn2 = singleCardDeck.draw(discardPile);
      expect(drawn2).toBeDefined();
      expect(['card_2', 'card_3']).toContain(drawn2.id);
      expect(discardPile.length).toBe(0); // Discard pile was emptied into deck
      expect(singleCardDeck.count).toBe(1); // One card remains in deck
    });

    test('Deck Refine: Looks at top 3 cards, keeps 1 to hand, places 2 on bottom', () => {
      const c1 = new Card({ id: 'c1', name: '1', type: CardTypes.ITEM });
      const c2 = new Card({ id: 'c2', name: '2', type: CardTypes.ITEM });
      const c3 = new Card({ id: 'c3', name: '3', type: CardTypes.ITEM });
      const c4 = new Card({ id: 'c4', name: '4', type: CardTypes.ITEM });
      const deck = new Deck([c1, c2, c3, c4]);

      // Refine and choose index 1 ('c2')
      const kept = deck.refine(1);
      expect(kept.id).toBe('c2');
      // Deck had c4, now gets c1 and c3 at bottom
      expect(deck.cards.map(c => c.id)).toEqual(['c4', 'c1', 'c3']);
    });
  });

  describe('Mat Limits & Move Placement', () => {
    let player;
    beforeEach(() => {
      player = new Player({
        id: 'p1',
        name: 'Ash',
        pokemon: new Pokemon({ name: PokemonNames.CHARIZARD }),
        startingEp: 10,
        startingAp: 5
      });
    });

    test('Mat can hold up to 4 attack moves', () => {
      for (let i = 1; i <= 4; i++) {
        const move = new Card({
          id: `atk_${i}`,
          name: `Atk ${i}`,
          type: CardTypes.ATTACK_MOVE,
          subType: MoveSubTypes.ATTACK
        });
        player.hand.push(move);
        player.movesPlacedThisTurn = 0; // reset for test isolation
        player.placeMove(move);
      }
      expect(player.mat.attackMoves.length).toBe(4);

      // Attempting 5th attack move should throw
      const fifthMove = new Card({
        id: 'atk_5',
        name: 'Atk 5',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK
      });
      player.hand.push(fifthMove);
      player.movesPlacedThisTurn = 0;
      expect(() => player.placeMove(fifthMove)).toThrow(/attack limit reached/i);
    });

    test('Mat can hold up to 2 defense moves', () => {
      for (let i = 1; i <= 2; i++) {
        const move = new Card({
          id: `def_${i}`,
          name: `Def ${i}`,
          type: CardTypes.DEFENSE_MOVE,
          subType: MoveSubTypes.DEFENSE
        });
        player.hand.push(move);
        player.movesPlacedThisTurn = 0;
        player.placeMove(move);
      }
      expect(player.mat.defenseMoves.length).toBe(2);

      // Attempting 3rd defense move should throw
      const thirdMove = new Card({
        id: 'def_3',
        name: 'Def 3',
        type: CardTypes.DEFENSE_MOVE,
        subType: MoveSubTypes.DEFENSE
      });
      player.hand.push(thirdMove);
      player.movesPlacedThisTurn = 0;
      expect(() => player.placeMove(thirdMove)).toThrow(/defense limit reached/i);
    });

    test('Placing a move costs 2 EP and grants 1 AP', () => {
      const move = new Card({
        id: 'atk_1',
        name: 'Slash',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK
      });
      player.hand.push(move);
      const initialEp = player.ep;
      const initialAp = player.ap;

      player.placeMove(move);

      expect(player.ep).toBe(initialEp - 2);
      expect(player.ap).toBe(initialAp + 1);
      expect(player.movesPlacedThisTurn).toBe(1);
    });

    test('Cannot place more than 1 move per turn', () => {
      const move1 = new Card({
        id: 'atk_1',
        name: 'Slash',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK
      });
      const move2 = new Card({
        id: 'atk_2',
        name: 'Scratch',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK
      });
      player.hand.push(move1, move2);

      player.placeMove(move1);
      expect(() => player.placeMove(move2)).toThrow(/only place 1 move per turn/i);
    });

    test('Cannot place a move without at least 2 EP', () => {
      player.ep = 1;
      const move = new Card({
        id: 'atk_1',
        name: 'Slash',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK
      });
      player.hand.push(move);

      expect(() => player.placeMove(move)).toThrow(/not enough ep/i);
    });

    test('Cannot place item cards on the mat', () => {
      const item = new Card({ id: 'item_1', name: 'Potion', type: CardTypes.ITEM });
      player.hand.push(item);
      expect(() => player.placeMove(item)).toThrow(/only attack or defense moves/i);
    });
  });

  describe('Card Selling & Discarding', () => {
    let player;
    beforeEach(() => {
      player = new Player({
        id: 'p1',
        name: 'Ash',
        pokemon: new Pokemon({ name: PokemonNames.CHARIZARD }),
        startingEp: 5,
        startingAp: 5
      });
    });

    test('Selling card from hand grants 1 EP and 1 AP', () => {
      const card = new Card({ id: 'c1', name: 'Item', type: CardTypes.ITEM });
      player.hand.push(card);

      const sold = player.sellCardFromHand('c1');
      expect(sold.id).toBe('c1');
      expect(player.ep).toBe(6);
      expect(player.ap).toBe(6);
      expect(player.discardPile).toContain(sold);
      expect(player.hand).not.toContain(sold);
    });

    test('Cards on mat cannot be sold', () => {
      expect(() => player.sellCardFromMat()).toThrow(
        /cards currently on the mat cannot be sold/i
      );
    });

    test('Cards on mat can only be discarded (no EP/AP gained)', () => {
      const move = new Card({
        id: 'atk_1',
        name: 'Slash',
        type: CardTypes.ATTACK_MOVE,
        subType: MoveSubTypes.ATTACK
      });
      player.hand.push(move);
      player.placeMove(move);

      const epBefore = player.ep;
      const apBefore = player.ap;

      const discarded = player.discardFromMat('atk_1');
      expect(discarded.id).toBe('atk_1');
      expect(player.mat.attackMoves.length).toBe(0);
      expect(player.discardPile).toContain(discarded);
      // No EP or AP gained from discarding
      expect(player.ep).toBe(epBefore);
      expect(player.ap).toBe(apBefore);
    });
  });

  describe('Hand Size Constraint', () => {
    let player;
    beforeEach(() => {
      player = new Player({
        id: 'p1',
        name: 'Ash',
        pokemon: new Pokemon({ name: PokemonNames.CHARIZARD })
      });
    });

    test('Starting hand size is 5 cards', () => {
      player.drawInitialHand();
      expect(player.hand.length).toBe(Rules.STARTING_HAND_SIZE);
    });

    test('Enforces maximum hand size of 5 at turn end', () => {
      for (let i = 1; i <= 7; i++) {
        player.hand.push(new Card({ id: `c_${i}`, name: `Card ${i}`, type: CardTypes.ITEM }));
      }
      expect(player.hand.length).toBe(7);

      // Must discard 2 cards
      const discarded = player.enforceHandLimit(['c_1', 'c_2']);
      expect(discarded.length).toBe(2);
      expect(player.hand.length).toBe(5);
    });

    test('Throws error if player fails to provide enough discards when hand > 5', () => {
      for (let i = 1; i <= 7; i++) {
        player.hand.push(new Card({ id: `c_${i}`, name: `Card ${i}`, type: CardTypes.ITEM }));
      }
      expect(() => player.enforceHandLimit(['c_1'])).toThrow(/must discard at least 2/i);
    });
  });
});
