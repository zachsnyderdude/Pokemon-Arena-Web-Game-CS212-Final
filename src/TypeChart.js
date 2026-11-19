/**
 * Type matchups (SPECS section 6): +2 Enhanced, -2 Weakened, 0 Neutral.
 */

const { Rules, Elements } = require('./Constants');

// Standard Pokémon type matchups: attacker element -> defender element -> advantage (+2) or disadvantage (-2)
const TypeMatchups = {
  [Elements.FIRE]: {
    strongAgainst: [Elements.GRASS, Elements.STEEL],
    weakAgainst: [Elements.WATER, Elements.DRAGON]
  },
  [Elements.WATER]: {
    strongAgainst: [Elements.FIRE],
    weakAgainst: [Elements.ELECTRIC, Elements.GRASS]
  },
  [Elements.GRASS]: {
    strongAgainst: [Elements.WATER],
    weakAgainst: [Elements.FIRE, Elements.FLYING, Elements.POISON]
  },
  [Elements.ELECTRIC]: {
    strongAgainst: [Elements.WATER, Elements.FLYING],
    weakAgainst: [Elements.DRAGON]
  },
  [Elements.FLYING]: {
    strongAgainst: [Elements.GRASS],
    weakAgainst: [Elements.ELECTRIC, Elements.STEEL]
  },
  [Elements.DRAGON]: {
    strongAgainst: [Elements.DRAGON],
    weakAgainst: [Elements.FAIRY, Elements.STEEL]
  },
  [Elements.GHOST]: {
    strongAgainst: [Elements.PSYCHIC, Elements.GHOST],
    weakAgainst: [Elements.DARK]
  },
  [Elements.POISON]: {
    strongAgainst: [Elements.GRASS, Elements.FAIRY],
    weakAgainst: [Elements.GHOST, Elements.STEEL]
  },
  [Elements.DARK]: {
    strongAgainst: [Elements.PSYCHIC, Elements.GHOST],
    weakAgainst: [Elements.FAIRY]
  },
  [Elements.STEEL]: {
    strongAgainst: [Elements.FAIRY],
    weakAgainst: [Elements.FIRE, Elements.ELECTRIC]
  },
  [Elements.FAIRY]: {
    strongAgainst: [Elements.DRAGON, Elements.DARK],
    weakAgainst: [Elements.POISON, Elements.STEEL]
  },
  [Elements.PSYCHIC]: {
    strongAgainst: [Elements.POISON],
    weakAgainst: [Elements.STEEL, Elements.DARK]
  }
};

/**
 * Typing relationship of an attacking element against a defending element.
 * @returns {number} +2 (advantage), -2 (disadvantage) or 0
 */
function getTypingModifier(attackElement, defenderElement) {
  if (!attackElement || !defenderElement) return Rules.TYPE_NEUTRAL_MODIFIER;
  const matchups = TypeMatchups[attackElement];
  if (!matchups) return Rules.TYPE_NEUTRAL_MODIFIER;
  if (matchups.strongAgainst && matchups.strongAgainst.includes(defenderElement)) return Rules.TYPE_ADVANTAGE_MODIFIER;
  if (matchups.weakAgainst && matchups.weakAgainst.includes(defenderElement)) return Rules.TYPE_DISADVANTAGE_MODIFIER;
  return Rules.TYPE_NEUTRAL_MODIFIER;
}

module.exports = { TypeMatchups, getTypingModifier };
