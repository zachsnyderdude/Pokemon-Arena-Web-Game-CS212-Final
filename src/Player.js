/**
 * Player Model & Mat Management
 * Implements Sections 1, 2, 3, 4 of SPECS.md
 */

const {
  Rules,
  CardTypes,
  MoveSubTypes,
  Phases,
  Tokens,
  StatusEffects
} = require('./Constants');
const Deck = require('./Deck');

class Player {
  constructor({
    id,
    name,
    pokemon,
    deck = null,
    startingEp = Rules.STARTING_EP,
    startingAp = Rules.STARTING_AP
  }) {
    this.id = id;
    this.name = name;
    this.pokemon = pokemon;
    this.deck = deck || Deck.createStandardDeck(pokemon?.type);
    this.discardPile = [];
    this.hand = [];

    // Mat: up to 4 attack moves, up to 2 defense moves
    this.mat = {
      attackMoves: [],
      defenseMoves: []
    };

    // Economy
    this.ep = startingEp;
    this.ap = startingAp;

    // Per-turn tracking counters
    this.movesPlacedThisTurn = 0;
    this.itemsUsedThisTurn = 0;
    this.resourcesExchangedThisTurn = 0;
    this.attacksPerformedThisTurn = 0;
  }

  resetTurnCounters() {
    this.movesPlacedThisTurn = 0;
    this.itemsUsedThisTurn = 0;
    this.resourcesExchangedThisTurn = 0;
    this.attacksPerformedThisTurn = 0;
  }

  // --- Hand & Draw Operations ---
  drawCard() {
    const card = this.deck.draw(this.discardPile);
    if (card) {
      this.hand.push(card);
    }
    return card;
  }

  drawInitialHand() {
    const drawn = this.deck.drawMultiple(Rules.STARTING_HAND_SIZE, this.discardPile);
    this.hand.push(...drawn);
    return drawn;
  }

  /**
   * Main Phase action: Draw an extra card for 3 EP.
   */
  drawExtraCard() {
    if (this.ep < Rules.EXTRA_CARD_EP_COST) {
      throw new Error(`Not enough EP to draw extra card. Needs ${Rules.EXTRA_CARD_EP_COST} EP, has ${this.ep} EP.`);
    }
    this.ep -= Rules.EXTRA_CARD_EP_COST;
    const card = this.drawCard();
    return card;
  }

  /**
   * Main Phase action: Refine deck for 5 EP.
   * Look at top 3 cards, keep 1, place other 2 on bottom.
   */
  refine(keepIndex = 0) {
    if (this.ep < Rules.REFINE_EP_COST) {
      throw new Error(`Not enough EP to refine deck. Needs ${Rules.REFINE_EP_COST} EP, has ${this.ep} EP.`);
    }
    this.ep -= Rules.REFINE_EP_COST;
    const keptCard = this.deck.refine(keepIndex);
    this.hand.push(keptCard);
    return keptCard;
  }

  // --- Mat Operations ---
  /**
   * Place a move on the mat.
   * - During Setup Phase: 1 attack move and 1 defense move for free (0 EP cost, does not grant 1 AP).
   * - During regular turn: 1 new move per turn, costs 2 EP, grants 1 AP.
   * - Max 4 attack moves and 2 defense moves on mat.
   *
   * @param {string|Card} cardOrId
   * @param {boolean} isFree - true during setup phase
   */
  placeMove(cardOrId, isFree = false) {
    const cardIndex = typeof cardOrId === 'string'
      ? this.hand.findIndex(c => c.id === cardOrId)
      : this.hand.indexOf(cardOrId);

    if (cardIndex === -1) {
      throw new Error('Card is not in player hand');
    }

    const card = this.hand[cardIndex];

    if (!card.isAttackMove() && !card.isDefenseMove()) {
      throw new Error('Only attack or defense moves can be placed on the mat');
    }

    if (!isFree) {
      if (this.movesPlacedThisTurn >= 1) {
        throw new Error('Can only place 1 move per turn');
      }
      if (this.ep < Rules.MOVE_PLACE_EP_COST) {
        throw new Error(`Not enough EP to place move. Requires ${Rules.MOVE_PLACE_EP_COST} EP, has ${this.ep} EP.`);
      }
    }

    // Check mat limits
    if (card.isAttackMove()) {
      if (this.mat.attackMoves.length >= Rules.MAT_MAX_ATTACK_MOVES) {
        throw new Error(`Mat attack limit reached (${Rules.MAT_MAX_ATTACK_MOVES} max)`);
      }
      this.hand.splice(cardIndex, 1);
      this.mat.attackMoves.push(card);
    } else if (card.isDefenseMove()) {
      if (this.mat.defenseMoves.length >= Rules.MAT_MAX_DEFENSE_MOVES) {
        throw new Error(`Mat defense limit reached (${Rules.MAT_MAX_DEFENSE_MOVES} max)`);
      }
      this.hand.splice(cardIndex, 1);
      this.mat.defenseMoves.push(card);
    }

    if (!isFree) {
      this.ep -= Rules.MOVE_PLACE_EP_COST;
      this.ap += Rules.MOVE_PLACE_AP_GAIN;
      this.movesPlacedThisTurn += 1;
    }

    return card;
  }

  /**
   * Discard a card from the mat. Cards on the mat cannot be sold, only discarded.
   * No EP/AP gained. Card goes to discard pile.
   */
  discardFromMat(cardId) {
    let card = null;
    const atkIndex = this.mat.attackMoves.findIndex(c => c.id === cardId);
    if (atkIndex !== -1) {
      card = this.mat.attackMoves.splice(atkIndex, 1)[0];
    } else {
      const defIndex = this.mat.defenseMoves.findIndex(c => c.id === cardId);
      if (defIndex !== -1) {
        card = this.mat.defenseMoves.splice(defIndex, 1)[0];
      }
    }

    if (!card) {
      throw new Error(`Card ${cardId} is not on the mat`);
    }

    this.discardPile.push(card);
    return card;
  }

  /**
   * Cards on mat CANNOT be sold.
   */
  sellCardFromMat() {
    throw new Error('Cards currently on the mat cannot be sold, they can only be discarded');
  }

  /**
   * Sell a card from hand: Gain 1 EP and 1 AP.
   * Discarded card goes face up into discard pile.
   */
  sellCardFromHand(cardId) {
    const index = this.hand.findIndex(c => c.id === cardId);
    if (index === -1) {
      throw new Error(`Card ${cardId} is not in hand`);
    }
    const card = this.hand.splice(index, 1)[0];
    this.discardPile.push(card);
    this.ep += Rules.CARD_SELL_EP_GAIN;
    this.ap += Rules.CARD_SELL_AP_GAIN;
    return card;
  }

  /**
   * Discard a card from hand (without selling).
   */
  discardFromHand(cardId) {
    const index = this.hand.findIndex(c => c.id === cardId);
    if (index === -1) {
      throw new Error(`Card ${cardId} is not in hand`);
    }
    const card = this.hand.splice(index, 1)[0];
    this.discardPile.push(card);
    return card;
  }

  /**
   * Use an item card from hand.
   * Limit: only 1 item can be used each turn.
   */
  useItem(cardId, targetState = {}) {
    if (this.itemsUsedThisTurn >= 1) {
      throw new Error('Only 1 item can be used each turn');
    }

    const index = this.hand.findIndex(c => c.id === cardId);
    if (index === -1) {
      throw new Error(`Item ${cardId} is not in hand`);
    }

    const card = this.hand[index];
    if (!card.isItem()) {
      throw new Error(`Card ${card.name} is not an item`);
    }

    // Rare Candy item logic check
    if (card.effects?.isRareCandy) {
      if (this.ep < 5 || this.ap < 5) {
        throw new Error('Rare Candy requires 5 EP and 5 AP');
      }
      this.ep -= 5;
      this.ap -= 5;
      const allocations = targetState.statAllocations || [];
      this.pokemon.levelUp(allocations);
    }

    // Remove from hand, put in discard
    this.hand.splice(index, 1);
    this.discardPile.push(card);
    this.itemsUsedThisTurn += 1;
    return card;
  }

  // --- Economy & Exchange ---
  /**
   * Resource Exchange: Convert AP to EP or EP to AP.
   * Max 5 points exchanged per turn. 1-to-1 conversion.
   */
  exchangeResources(fromType, toType, amount) {
    if (amount <= 0 || !Number.isInteger(amount)) {
      throw new Error('Exchange amount must be a positive integer');
    }

    if (this.resourcesExchangedThisTurn + amount > Rules.MAX_RESOURCE_EXCHANGE_PER_TURN) {
      throw new Error(`Cannot exchange more than ${Rules.MAX_RESOURCE_EXCHANGE_PER_TURN} points per turn`);
    }

    if (fromType === 'AP' && toType === 'EP') {
      if (this.ap < amount) {
        throw new Error(`Not enough AP to exchange. Has ${this.ap}, needs ${amount}`);
      }
      this.ap -= amount;
      this.ep += amount;
    } else if (fromType === 'EP' && toType === 'AP') {
      if (this.ep < amount) {
        throw new Error(`Not enough EP to exchange. Has ${this.ep}, needs ${amount}`);
      }
      this.ep -= amount;
      this.ap += amount;
    } else {
      throw new Error('Invalid resource exchange types. Must be EP to AP or AP to EP');
    }

    this.resourcesExchangedThisTurn += amount;
    return { ep: this.ep, ap: this.ap };
  }

  /**
   * Standard Level Up:
   * Cost: Level-based EP cost (e.g. current level or target level EP) + 5 AP.
   * Note: SPECS says: "The requirement to level up is spending EP + 5 AP. (Note: Items like Rare Candy can override this to 5 EP and 5 AP)."
   * Default EP cost: next level (e.g., Level 0->1 costs 1 EP + 5 AP, or levelEpCost parameter).
   */
  levelUpPokemon(statAllocations = [], epCost = null) {
    const requiredEp = epCost !== null ? epCost : (this.pokemon.level + 1);
    const requiredAp = 5;

    if (this.ep < requiredEp) {
      throw new Error(`Not enough EP to level up. Requires ${requiredEp} EP, has ${this.ep}`);
    }
    if (this.ap < requiredAp) {
      throw new Error(`Not enough AP to level up. Requires ${requiredAp} AP, has ${this.ap}`);
    }

    this.ep -= requiredEp;
    this.ap -= requiredAp;
    return this.pokemon.levelUp(statAllocations);
  }

  /**
   * Enforces hand size limit (max 5 cards).
   * If hand > 5, must discard down to 5.
   */
  enforceHandLimit(cardIdsToDiscard = []) {
    const excess = this.hand.length - Rules.MAX_HAND_SIZE;
    if (excess <= 0) {
      return [];
    }

    if (cardIdsToDiscard.length < excess) {
      throw new Error(
        `Hand size is ${this.hand.length}. Must discard at least ${excess} card(s) to meet hand limit of ${Rules.MAX_HAND_SIZE}`
      );
    }

    const discarded = [];
    for (const cardId of cardIdsToDiscard.slice(0, excess)) {
      discarded.push(this.discardFromHand(cardId));
    }
    return discarded;
  }
}

module.exports = Player;
