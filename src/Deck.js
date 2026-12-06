/**
 * Deck Management
 * Implements Section 2 of SPECS.md
 */

const Card = require('./Card');
const { CardTypes, MoveSubTypes, Elements, Rules } = require('./Constants');

class Deck {
  constructor(cards = []) {
    this.cards = [...cards];
    // Each deck carries its own random-number state. Reshuffles (empty deck, tutor searches) draw from it,
    // so two copies of the same game that get the same actions stay identical (online play relies on this).
    // The state lives in the game state, so Undo and deep clones keep it consistent.
    this.seed = Math.floor(Math.random() * 4294967296) >>> 0;
  }

  /** Next number in [0, 1) from this deck's own generator (mulberry32). */
  random() {
    this.seed = (this.seed + 0x6D2B79F5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  get count() {
    return this.cards.length;
  }

  isEmpty() {
    return this.cards.length === 0;
  }

  /**
   * Shuffles an array of cards using Fisher-Yates.
   * @param {Array<Card>} array
   * @param {Function} [randomFn] optional PRNG for deterministic testing
   */
  static shuffle(array, randomFn = Math.random) {
    const list = [...array];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(randomFn() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  /**
   * Draws top card. If deck is empty and discard pile has cards,
   * reshuffles discard pile into deck before drawing.
   * @param {Array<Card>} discardPile
   * @param {Function} [randomFn]
   * @returns {Card|null}
   */
  draw(discardPile = [], randomFn = () => this.random()) {
    if (this.cards.length === 0) {
      if (discardPile && discardPile.length > 0) {
        this.cards = Deck.shuffle(discardPile, randomFn);
        discardPile.length = 0; // Clear discard pile
      } else {
        return null;
      }
    }
    return this.cards.shift() || null;
  }

  /**
   * Draws N cards, refreshing from discard pile as needed.
   * @param {number} count
   * @param {Array<Card>} discardPile
   * @returns {Array<Card>}
   */
  drawMultiple(count, discardPile = []) {
    const drawn = [];
    for (let i = 0; i < count; i++) {
      const card = this.draw(discardPile);
      if (card) {
        drawn.push(card);
      } else {
        break;
      }
    }
    return drawn;
  }

  /**
   * Refine: Look at top 3 cards, keep 1, place other 2 on the bottom of deck.
   * @param {number} keepIndex - index within the top 3 cards to keep (0, 1, or 2)
   * @returns {Card} the kept card
   */
  refine(keepIndex = 0, count = 3) {
    if (this.cards.length === 0) {
      throw new Error('Cannot refine an empty deck');
    }
    const countToExamine = Math.min(count, this.cards.length);
    const topCards = this.cards.splice(0, countToExamine);

    if (keepIndex < 0 || keepIndex >= topCards.length) {
      throw new Error(`Invalid keepIndex: ${keepIndex}. Must be between 0 and ${topCards.length - 1}`);
    }

    const keptCard = topCards.splice(keepIndex, 1)[0];
    // Put remaining cards at the bottom of the deck
    this.cards.push(...topCards);
    return keptCard;
  }

  /**
   * Builds a real 60-card deck from the card registry (public/assets/cards.json):
   *   • all 16 of the Pokémon's own cards (5 Atk, 5 Sp Atk, 3 Def, 3 Sp Def)
   *   • 16 of the 18 General cards, kept per type (5 / 5 / 3 / 3)
   *   • 28 of the 32 Item cards
   * The cards left out are chosen at random. The deck is returned shuffled.
   *
   * @param {object}   registry    parsed cards.json
   * @param {string}   pokemonId   'charizard' | 'gengar' | 'pikachu' | 'umbreon'
   * @param {Function} [randomFn]  PRNG (for deterministic tests)
   * @returns {Deck}
   */
  static fromCardData(registry, pokemonId, randomFn = Math.random) {
    const own = Object.values(registry[`${pokemonId}sCards`] || {});
    if (own.length === 0) throw new Error(`No cards found for Pokémon "${pokemonId}"`);

    const general = Object.values(registry.generalCards || {});
    const generalKept = Object.entries(Rules.DECK_GENERAL_BY_TYPE).flatMap(([type, count]) =>
      Deck.shuffle(general.filter(c => c.cardType === type), randomFn).slice(0, count)
    );

    const items = Object.values(registry.itemCards || {}).filter(c => c.cardType === 'item');
    const itemsKept = Deck.shuffle(items, randomFn).slice(0, Rules.DECK_ITEM_CARDS);

    const cards = [...own, ...generalKept, ...itemsKept].map(d => Card.fromData(d));
    if (cards.length !== Rules.DECK_TOTAL_CARDS) {
      throw new Error(`Deck for ${pokemonId} has ${cards.length} cards, expected ${Rules.DECK_TOTAL_CARDS}`);
    }
    const deck = new Deck(Deck.shuffle(cards, randomFn));
    deck.seed = Math.floor(randomFn() * 4294967296) >>> 0;   // later reshuffles follow from the same seed
    return deck;
  }

  /**
   * Generates a standard 60-card Pokémon Arena deck according to Section 2:
   * - 20 Attack Moves: 10 Physical Attack, 10 Special Attack
   * - 12 Defense Moves: 6 Physical Defense, 6 Special Defense
   * - 28 Item Cards
   *
   * @param {string} pokemonType Element type for thematic moves
   * @returns {Deck}
   */
  static createStandardDeck(pokemonType = Elements.FIRE) {
    const cards = [];

    // 10 Physical Attack moves
    for (let i = 1; i <= Rules.DECK_PHYSICAL_ATTACK_MOVES; i++) {
      cards.push(
        new Card({
          id: `atk_phys_${i}`,
          name: `Physical Strike ${i}`,
          type: CardTypes.ATTACK_MOVE,
          subType: MoveSubTypes.ATTACK,
          element: pokemonType,
          baseDamage: 3 + (i % 3),
          apCost: 1 + (i % 2)
        })
      );
    }

    // 10 Special Attack moves
    for (let i = 1; i <= Rules.DECK_SPECIAL_ATTACK_MOVES; i++) {
      cards.push(
        new Card({
          id: `atk_spec_${i}`,
          name: `Special Blast ${i}`,
          type: CardTypes.ATTACK_MOVE,
          subType: MoveSubTypes.SPECIAL_ATTACK,
          element: pokemonType,
          baseDamage: 4 + (i % 3),
          apCost: 2
        })
      );
    }

    // 6 Physical Defense moves
    for (let i = 1; i <= Rules.DECK_PHYSICAL_DEFENSE_MOVES; i++) {
      cards.push(
        new Card({
          id: `def_phys_${i}`,
          name: `Guard ${i}`,
          type: CardTypes.DEFENSE_MOVE,
          subType: MoveSubTypes.DEFENSE,
          element: Elements.NORMAL,
          baseBlock: 2 + (i % 2),
          apCost: 1
        })
      );
    }

    // 6 Special Defense moves
    for (let i = 1; i <= Rules.DECK_SPECIAL_DEFENSE_MOVES; i++) {
      cards.push(
        new Card({
          id: `def_spec_${i}`,
          name: `Barrier ${i}`,
          type: CardTypes.DEFENSE_MOVE,
          subType: MoveSubTypes.SPECIAL_DEFENSE,
          element: Elements.NORMAL,
          baseBlock: 3,
          apCost: 1
        })
      );
    }

    // 28 Item Cards
    for (let i = 1; i <= Rules.DECK_ITEM_CARDS; i++) {
      const isRareCandy = i === 1;
      cards.push(
        new Card({
          id: `item_${i}`,
          name: isRareCandy ? 'Rare Candy' : `Item ${i}`,
          type: CardTypes.ITEM,
          description: isRareCandy ? 'Reduce the level up requirement to 3 EP and 3 AP' : 'Standard utility item',
          effects: isRareCandy ? { isRareCandy: true } : {}
        })
      );
    }

    return new Deck(cards);
  }
}

module.exports = Deck;
