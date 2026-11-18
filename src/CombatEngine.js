/**
 * Combat & Damage Calculation Engine
 * Implements Section 6, 8, 9, 10 of SPECS.md
 */

const {
  Rules,
  StatusEffects,
  Tokens,
  PokemonNames,
  Elements,
  MoveSubTypes,
  StatTypes
} = require('./Constants');
const StatCalculator = require('./StatCalculator');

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

class CombatEngine {
  /**
   * Determine typing relationship (+2 Enhanced, -2 Weakened, 0 Neutral)
   * @param {string} attackElement
   * @param {string} defenderElement
   * @returns {number}
   */
  static getTypingModifier(attackElement, defenderElement) {
    if (!attackElement || !defenderElement) return Rules.TYPE_NEUTRAL_MODIFIER;
    const matchups = TypeMatchups[attackElement];
    if (!matchups) return Rules.TYPE_NEUTRAL_MODIFIER;

    if (matchups.strongAgainst && matchups.strongAgainst.includes(defenderElement)) {
      return Rules.TYPE_ADVANTAGE_MODIFIER; // +2
    }
    if (matchups.weakAgainst && matchups.weakAgainst.includes(defenderElement)) {
      return Rules.TYPE_DISADVANTAGE_MODIFIER; // -2
    }
    return Rules.TYPE_NEUTRAL_MODIFIER; // 0
  }

  /**
   * Calculates and executes a single attack following the strict 8-step combat sequence.
   *
   * @param {object} params
   * @param {Player} params.attackerPlayer
   * @param {Player} params.defenderPlayer
   * @param {Card} params.attackCard
   * @param {Card} [params.defenseCard] optional defense card chosen by defender
   * @param {object} [params.options]
   * @param {boolean} [params.options.payUmbreonSynchronizeCost] whether defender pays 3 EP to negate Synchronize
   * @returns {object} Combat execution result report
   */
  static executeAttack({
    attackerPlayer,
    defenderPlayer,
    attackCard,
    defenseCard = null,
    options = {}
  }) {
    const attackerPokemon = attackerPlayer.pokemon;
    const defenderPokemon = defenderPlayer.pokemon;

    // --- Step 1: Declare Attack ---
    // Check if attack card is active on attacker's mat
    const hasMoveOnMat = attackerPlayer.mat.attackMoves.some(c => c.id === attackCard.id);
    if (!hasMoveOnMat) {
      throw new Error(`Attack move ${attackCard.name} is not on attacker's active mat`);
    }

    // Confusion check: "The target cannot use the same move twice in a row"
    if (attackerPokemon.hasStatusEffect(StatusEffects.CONFUSION)) {
      if (attackerPokemon.lastMoveUsed === attackCard.id) {
        throw new Error(`Confusion prevents ${attackerPokemon.name} from using the same move twice in a row`);
      }
    }

    // Gengar Cursed Body check: "When an opponent attacks Gengar, they cannot use the same attack move two turns in a row"
    if (attackerPokemon.cursedMoveId === attackCard.id) {
      throw new Error(`Cursed Body prevents using ${attackCard.name} this turn`);
    }

    // Calculate AP cost (Paralysis adds +1 AP)
    let attackApCost = attackCard.apCost;
    if (attackerPokemon.hasStatusEffect(StatusEffects.PARALYSIS)) {
      attackApCost += 1;
    }

    if (attackerPlayer.ap < attackApCost) {
      throw new Error(
        `Not enough AP to declare attack. Requires ${attackApCost} AP, has ${attackerPlayer.ap} AP.`
      );
    }
    attackerPlayer.ap -= attackApCost;

    // --- Step 2: Opponent Defends ---
    let defenseApCost = 0;
    let blockValue = 0;

    if (defenseCard) {
      const hasDefOnMat = defenderPlayer.mat.defenseMoves.some(c => c.id === defenseCard.id);
      if (!hasDefOnMat) {
        throw new Error(`Defense move ${defenseCard.name} is not on defender's active mat`);
      }

      // Copy Cat: uses the same defense card the attacker last used, and
      // costs 1 extra AP on top of that card's own cost.
      let usedDefense = defenseCard;
      let copyCatExtraAp = 0;
      if (defenseCard.effects?.copyLastDefense) {
        usedDefense = attackerPokemon.lastDefenseCard;
        if (!usedDefense) {
          throw new Error('Copy Cat has no defense card to copy: the opponent has not used one yet');
        }
        copyCatExtraAp = Rules.COPY_CAT_EXTRA_AP;
      }

      defenseApCost = usedDefense.apCost + copyCatExtraAp;
      if (defenderPokemon.hasStatusEffect(StatusEffects.PARALYSIS)) {
        defenseApCost += 1;
      }

      if (defenderPlayer.ap < defenseApCost) {
        throw new Error(
          `Not enough AP to play defense card. Requires ${defenseApCost} AP, has ${defenderPlayer.ap} AP.`
        );
      }
      defenderPlayer.ap -= defenseApCost;
      blockValue = usedDefense.baseBlock;
      defenderPokemon.lastDefenseCard = usedDefense;
    }

    // --- Step 3: Base Damage ---
    const baseDamage = attackCard.baseDamage;

    // --- Step 4: Apply Typing & Passive Boosts ---
    let typingModifier = this.getTypingModifier(attackCard.element, defenderPokemon.type);

    // Sleep: "Attacks from an asleep Pokémon cannot benefit from Typing advantages"
    if (attackerPokemon.hasStatusEffect(StatusEffects.SLEEP) && typingModifier > 0) {
      typingModifier = 0;
    }

    // Charizard (Blaze): "When at or below 1/4 of health, all Fire Type moves deal an extra 2 damage."
    let blazeBonus = 0;
    if (attackerPokemon.isBlazeActive() && attackCard.element === Elements.FIRE) {
      blazeBonus = 2;
    }

    // --- Step 5: Apply Stat Bonuses ---
    // Handle Pikachu Lightning Rod (+4 Special Attack bonus on 4th attack)
    let bonusSpecialAttack = 0;
    if (attackerPokemon.consumeLightningRodBonus()) {
      bonusSpecialAttack = 4;
    }

    const modifiedAttacker = {
      ...attackerPokemon,
      stats: {
        ...attackerPokemon.stats,
        [StatTypes.SPECIAL_ATTACK]: Math.min(
          Rules.MAX_STAT_VALUE,
          attackerPokemon.stats[StatTypes.SPECIAL_ATTACK] + bonusSpecialAttack
        )
      },
      hasStatusEffect: (eff) => attackerPokemon.hasStatusEffect(eff)
    };

    const statModifier = StatCalculator.calculateNetStatModifier({
      moveSubType: attackCard.subType,
      attacker: modifiedAttacker,
      defender: defenderPokemon
    });

    // --- Step 6 & 7: Apply Tokens & Defense Card ---
    // Tokens:
    // Attacker Tokens
    let attackTokenModifier = 0;
    const attackerFrozen = attackerPokemon.hasStatusEffect(StatusEffects.FROZEN);

    if (attackerPokemon.hasToken(Tokens.ATTACK_BOOST)) {
      attackerPokemon.consumeToken(Tokens.ATTACK_BOOST);
      if (!attackerFrozen) {
        attackTokenModifier += 1;
      }
    }
    if (attackerPokemon.hasToken(Tokens.ATTACK_DRAIN)) {
      attackerPokemon.consumeToken(Tokens.ATTACK_DRAIN);
      attackTokenModifier -= 1;
    }

    // Defender Tokens
    let defenseTokenModifier = 0;
    const defenderFrozen = defenderPokemon.hasStatusEffect(StatusEffects.FROZEN);

    if (defenderPokemon.hasToken(Tokens.DEFENSE_BOOST)) {
      defenderPokemon.consumeToken(Tokens.DEFENSE_BOOST);
      if (!defenderFrozen) {
        defenseTokenModifier += 1;
      }
    }
    if (defenderPokemon.hasToken(Tokens.DEFENSE_DRAIN)) {
      defenderPokemon.consumeToken(Tokens.DEFENSE_DRAIN);
      defenseTokenModifier -= 1;
    }

    // Step 6: "Defense cards block card damage only and do not affect stat damage."
    // Card damage calculation:
    const totalBlock = Math.max(0, blockValue + defenseTokenModifier);
    const cardDamageBeforeBlock = Math.max(0, baseDamage + typingModifier + blazeBonus + attackTokenModifier);
    const effectiveCardDamage = Math.max(0, cardDamageBeforeBlock - totalBlock);

    // --- Step 8: Final Damage ---
    // "Add the calculated stat damage to the card's total damage, then deduct that total from the defender's HP."
    // "Stats never reduce base damage, and the maximum bonus applied by stats is +4 or -4."
    const finalDamage = Math.max(0, effectiveCardDamage + statModifier);

    // Apply damage to defender HP
    defenderPokemon.takeDamage(finalDamage);

    // Section 3: "Dealing damage grants 1 EP."
    if (finalDamage > 0) {
      attackerPlayer.ep += Rules.DAMAGE_DEALT_EP_GAIN;
    }

    // --- Step 9: Resolve Effects & Passives ---
    // Record last move used
    attackerPokemon.lastMoveUsed = attackCard.id;
    attackerPlayer.attacksPerformedThisTurn += 1;

    // Pikachu Lightning Rod tracking
    attackerPokemon.recordMoveForLightningRod(attackCard);

    // Gengar Cursed Body: "When an opponent attacks Gengar, they cannot use the same attack move two turns in a row."
    if (defenderPokemon.name === PokemonNames.GENGAR) {
      attackerPokemon.cursedMoveId = attackCard.id;
    }

    // Apply card effects (e.g. status infliction, tokens)
    let inflictedStatus = null;
    if (attackCard.effects?.inflictStatus) {
      inflictedStatus = attackCard.effects.inflictStatus;
      defenderPokemon.addStatusEffect(inflictedStatus);

      // Umbreon (Synchronize): "If Umbreon is inflicted with a status effect, the opponent who inflicted it receives the same effect unless they pay 3 EP."
      if (defenderPokemon.name === PokemonNames.UMBREON) {
        if (options.payUmbreonSynchronizeCost && attackerPlayer.ep >= 3) {
          attackerPlayer.ep -= 3;
        } else {
          // Reflect status to attacker
          attackerPokemon.addStatusEffect(inflictedStatus);
        }
      }
    }

    if (attackCard.effects?.grantToken) {
      attackerPokemon.addToken(attackCard.effects.grantToken);
    }

    return {
      baseDamage,
      typingModifier,
      blazeBonus,
      statModifier,
      blockValue: totalBlock,
      attackTokenModifier,
      defenseTokenModifier,
      cardDamage: effectiveCardDamage,
      finalDamage,
      attackerApSpent: attackApCost,
      defenderApSpent: defenseApCost,
      attackerEpGained: finalDamage > 0 ? Rules.DAMAGE_DEALT_EP_GAIN : 0,
      inflictedStatus,
      defenderRemainingHp: defenderPokemon.hp,
      isDefenderFainted: defenderPokemon.isFainted()
    };
  }
}

module.exports = CombatEngine;
