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
const { planItem } = require('./ItemEffects');
const { newFx } = require('./CardEffects');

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

    // Held Item slot: { card, remaining } while a Held item is equipped (remaining = upkeeps left, or null)
    this.heldItem = null;

    // Card-effect tracking (see CardEffects.js): what was used last, one-turn restrictions and so on
    this.fx = newFx();

    // One-shot modifiers set by items
    this.levelDiscount = false;     // Rare Candy: the next level up costs 3 EP and 3 AP
    this.attackApDiscount = 0;      // Choice Scarf: the next attack costs this much less AP

    // Free setup placements (one attack move and one defense move before turn 1)
    this.setupPlaced = { attack: false, defense: false };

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

  /** Refine without paying EP (Great Ball): look at the top `count` cards, keep one, the rest go to the bottom. */
  refineFree(keepIndex = 0, count = 3) {
    const keptCard = this.deck.refine(keepIndex, count);
    this.hand.push(keptCard);
    return keptCard;
  }

  /** The cards a refine would show right now (top 3 by default). */
  peekDeck(count = 3) {
    return this.deck.cards.slice(0, count);
  }

  /** Search the deck for a card (HM / TM): it goes to the hand and the deck is shuffled. */
  searchDeck(cardId, randomFn = () => this.deck.random()) {
    const index = this.deck.cards.findIndex(c => c.id === cardId);
    if (index === -1) {
      throw new Error('That card is not in your deck');
    }
    const [card] = this.deck.cards.splice(index, 1);
    this.hand.push(card);
    this.deck.cards = Deck.shuffle(this.deck.cards, randomFn);
    return card;
  }

  /** Return a card from the mat to the hand (Poke Ball). */
  returnMatCardToHand(cardId) {
    for (const row of [this.mat.attackMoves, this.mat.defenseMoves]) {
      const index = row.findIndex(c => c.id === cardId);
      if (index !== -1) {
        const [card] = row.splice(index, 1);
        this.hand.push(card);
        return card;
      }
    }
    throw new Error('That card is not on your mat');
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
   * Re-order the hand (a presentation choice, no cost): the card takes the place of `beforeCardId`
   * and that card and everything after it shift along. The hand never has empty spots.
   */
  reorderHand(cardId, beforeCardId) {
    const from = this.hand.findIndex(c => c.id === cardId);
    if (from === -1) throw new Error(`Card ${cardId} is not in hand`);
    const [card] = this.hand.splice(from, 1);
    const to = this.hand.findIndex(c => c.id === beforeCardId);
    this.hand.splice(to === -1 ? this.hand.length : to, 0, card);
    return card;
  }

  /**
   * Move a card already on the mat to another position in its row (free).
   * Mat rows stay packed with no empty spots, so the index is clamped to the row.
   */
  moveMatCard(cardId, toIndex) {
    for (const row of [this.mat.attackMoves, this.mat.defenseMoves]) {
      const from = row.findIndex(c => c.id === cardId);
      if (from === -1) continue;
      const [card] = row.splice(from, 1);
      row.splice(Math.max(0, Math.min(toIndex, row.length)), 0, card);
      return card;
    }
    throw new Error(`Card ${cardId} is not on the mat`);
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
   * Limit: only 1 item can be used each turn. The item's EP cost is paid, then it goes to the
   * discard pile (Held items go into the Held Item slot instead).
   */
  useItem(cardId, targetState = {}) {
    const options = targetState || {};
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

    // Legacy flag-based Rare Candy (levels up immediately for 3 EP and 3 AP)
    if (card.effects?.isRareCandy) {
      const { RARE_CANDY_EP_COST: epCost, RARE_CANDY_AP_COST: apCost } = Rules;
      if (this.ep < epCost || this.ap < apCost) {
        throw new Error(`Rare Candy requires ${epCost} EP and ${apCost} AP`);
      }
      this.ep -= epCost;
      this.ap -= apCost;
      const allocations = targetState.statAllocations || [];
      this.pokemon.levelUp(allocations);
      this.hand.splice(index, 1);
      this.discardPile.push(card);
      this.itemsUsedThisTurn += 1;
      return card;
    }

    // Plain items with no category are generic no-op items (used by tests); real cards always have one
    if (!card.category) {
      this.hand.splice(index, 1);
      this.discardPile.push(card);
      this.itemsUsedThisTurn += 1;
      return card;
    }

    // Data-driven items (cards.json): check the EP cost and what the item does
    if (card.epCost > 0 && this.ep < card.epCost) {
      throw new Error(`${card.name} costs ${card.epCost} EP and you have ${this.ep}`);
    }
    const plan = planItem(card, this, options);
    if (!plan.ok) {
      throw new Error(plan.reason);
    }

    this.ep -= card.epCost;
    this.hand.splice(index, 1);
    if (plan.held) {
      this.equipHeldItem(card, plan.duration);
    } else {
      this.discardPile.push(card);
    }
    plan.apply(this);
    this.itemsUsedThisTurn += 1;
    return card;
  }

  // --- Held Item slot ---
  equipHeldItem(card, remaining = null) {
    this.heldItem = { card, remaining };
    this.pokemon.heldItemId = card.id;
  }

  /** Remove the Held item (it goes to the discard pile). */
  discardHeldItem() {
    if (!this.heldItem) {
      throw new Error('You have no Held item to discard');
    }
    const { card } = this.heldItem;
    this.heldItem = null;
    this.pokemon.heldItemId = null;
    this.discardPile.push(card);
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

  /** What the next level up costs right now (Rare Candy makes it 3 EP and 3 AP). */
  getLevelUpCost() {
    return this.levelDiscount
      ? { ep: Rules.RARE_CANDY_EP_COST, ap: Rules.RARE_CANDY_AP_COST }
      : { ep: Rules.LEVEL_UP_EP_COST, ap: Rules.LEVEL_UP_AP_COST };
  }

  /**
   * Level up and keep the earned stat points to spend one at a time (Pokemon.allocateStatPoint).
   * Pays the level-up cost; a Rare Candy discount is used up.
   */
  levelUpBanked() {
    if (this.pokemon.level >= Rules.MAX_LEVEL) {
      throw new Error(`Already at the maximum level (${Rules.MAX_LEVEL})`);
    }
    const cost = this.getLevelUpCost();
    if (this.ep < cost.ep || this.ap < cost.ap) {
      throw new Error(`Needs ${cost.ep} EP and ${cost.ap} AP (you have ${this.ep} EP and ${this.ap} AP)`);
    }
    this.ep -= cost.ep;
    this.ap -= cost.ap;
    this.levelDiscount = false;
    return this.pokemon.levelUpBanked();
  }

  /**
   * Standard Level Up:
   * Cost: 5 EP and 5 AP (Rare Candy reduces it to 3 EP and 3 AP).
   * `epCost` can override the EP cost (used by tests).
   */
  levelUpPokemon(statAllocations = [], epCost = null) {
    const requiredEp = epCost !== null ? epCost : Rules.LEVEL_UP_EP_COST;
    const requiredAp = Rules.LEVEL_UP_AP_COST;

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
