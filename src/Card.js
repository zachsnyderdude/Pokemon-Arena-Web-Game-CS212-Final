/**
 * Card Model
 * Implements Section 2 of SPECS.md
 */

const { CardTypes, MoveSubTypes, Elements } = require('./Constants');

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
    this.description = description;
    this.effects = effects; // e.g. { inflictStatus: 'BURN', grantToken: 'ATTACK_BOOST' }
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
