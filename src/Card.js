/**
 * Card Model
 * Implements Section 2 of SPECS.md
 */

const { CardTypes, MoveSubTypes, Elements } = require('./Constants');

// cards.json cardType  ->  [engine type, engine subType]
const DATA_TYPES = {
  attack:         [CardTypes.ATTACK_MOVE,  MoveSubTypes.ATTACK],
  specialAttack:  [CardTypes.ATTACK_MOVE,  MoveSubTypes.SPECIAL_ATTACK],
  defense:        [CardTypes.DEFENSE_MOVE, MoveSubTypes.DEFENSE],
  specialDefense: [CardTypes.DEFENSE_MOVE, MoveSubTypes.SPECIAL_DEFENSE],
  item:           [CardTypes.ITEM, null]
};

class Card {
  constructor({
    id,
    name,
    type,
    subType = null,
    element = Elements.NORMAL,
    baseDamage = 0,
    baseBlock = 0,
    apCost = 0,
    epCost = 0,
    held = false,
    category = null,
    description = '',
    effects = {}
  }) {
    if (!id || !name || !type) {
      throw new Error('Card must have id, name, and type');
    }
    this.id = id;
    this.name = name;
    this.type = type;
    this.subType = subType;
    this.element = element;
    this.baseDamage = baseDamage;
    this.baseBlock = baseBlock;
    this.apCost = apCost;
    this.epCost = epCost;       // item cards are paid for with EP
    this.held = held;           // Held items sit in the Held Item slot after use
    this.category = category;   // item category printed on the card (HEAL, CURE ...)
    this.description = description;
    this.effects = effects; // e.g. { inflictStatus: 'BURN', grantToken: 'ATTACK_BOOST', copyLastDefense: true }
  }

  /**
   * Build an engine card from one entry of public/assets/cards.json.
   * Only game values are copied; display data (image, keyword spots) stays in the JSON
   * and is looked up by `id` by whoever renders the card.
   */
  static fromData(data) {
    const mapped = DATA_TYPES[data.cardType];
    if (!mapped) throw new Error(`Unknown card type "${data.cardType}" for card ${data.id}`);
    const [type, subType] = mapped;
    const element = Elements[String(data.typing || 'normal').toUpperCase()] || Elements.NORMAL;

    const effects = {};
    if (data.copiesLastDefense) effects.copyLastDefense = true;   // Copy Cat

    return new Card({
      id: data.id,
      name: data.name,
      type,
      subType,
      element,
      baseDamage: data.baseDamage || 0,
      baseBlock: data.baseBlock || 0,
      apCost: data.apCost || 0,
      epCost: data.epCost || 0,
      held: !!data.held,
      category: data.category || null,
      description: data.effect || '',
      effects
    });
  }

  isAttackMove() {
    return this.type === CardTypes.ATTACK_MOVE;
  }

  isDefenseMove() {
    return this.type === CardTypes.DEFENSE_MOVE;
  }

  isItem() {
    return this.type === CardTypes.ITEM;
  }

  isSpecial() {
    return (
      this.subType === MoveSubTypes.SPECIAL_ATTACK ||
      this.subType === MoveSubTypes.SPECIAL_DEFENSE
    );
  }
}

module.exports = Card;
