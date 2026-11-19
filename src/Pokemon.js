/**
 * Pokemon Model
 * Implements Sections 1, 5, 7, 8, 9, 10 of SPECS.md
 */

const {
  Rules,
  StatusEffects,
  Tokens,
  PokemonNames,
  Elements,
  StatTypes
} = require('./Constants');

class Pokemon {
  constructor({
    name = PokemonNames.CHARIZARD,
    type = Elements.FIRE,
    startingHp = Rules.STARTING_HP,
    level = 0,
    stats = {}
  } = {}) {
    this.name = name;
    this.type = type;
    this.startingHp = startingHp;
    this.maxHp = startingHp + 10; // Section 1: Starting HP + 10 (default cap 30)
    this.hp = startingHp;
    this.level = level;
    this.statPoints = 0;      // unspent stat points earned by levelling up (spend with allocateStatPoint)
    this.heldItemId = null;   // id of the Held item in the owner's Held Item slot (Safety Goggles etc.)

    // Stats: Attack, Special Attack, Defense, Special Defense (0-6)
    this.stats = {
      [StatTypes.ATTACK]: stats[StatTypes.ATTACK] || 0,
      [StatTypes.SPECIAL_ATTACK]: stats[StatTypes.SPECIAL_ATTACK] || 0,
      [StatTypes.DEFENSE]: stats[StatTypes.DEFENSE] || 0,
      [StatTypes.SPECIAL_DEFENSE]: stats[StatTypes.SPECIAL_DEFENSE] || 0
    };

    // Status effects map: statusName -> details (e.g. stacks for bleed)
    this.statusEffects = new Map();

    // Tokens array or map: tokenType -> count
    this.tokens = new Map();

    // Passive trackers
    this.consecutiveElectricMoves = 0; // For Pikachu Lightning Rod
    this.lightningRodActive = false;
    this.cursedMoveId = null; // For Gengar Cursed Body (opponent's locked move)
    this.lastMoveUsed = null; // For Confusion or general tracking
    this.lastDefenseCard = null; // Last defense card this Pokémon used (Copy Cat copies it)
    this.passiveOff = false;     // Curse: the passive ability is switched off for a turn
    this.statusSources = {};     // status -> id of the player who applied it (Binding Band)
  }

  isFainted() {
    return this.hp <= 0;
  }

  takeDamage(amount) {
    const damage = Math.max(0, Math.floor(amount));
    this.hp = Math.max(0, this.hp - damage);
    return damage;
  }

  heal(amount) {
    // Poison: "the target cannot gain HP"
    if (this.hasStatusEffect(StatusEffects.POISON)) {
      return 0;
    }
    const potentialHp = this.hp + Math.max(0, Math.floor(amount));
    const previousHp = this.hp;
    this.hp = Math.min(this.maxHp, potentialHp);
    return this.hp - previousHp;
  }

  // --- Status Effects ---
  hasStatusEffect(effect) {
    return this.statusEffects.has(effect);
  }

  getStatusStacks(effect) {
    return this.statusEffects.get(effect) || 0;
  }

  /** Can this status be applied right now? (Safety Goggles make the holder immune to Poison and Burn.) */
  canReceiveStatus(effect) {
    return !(this.heldItemId === 'safetyGoggles' && (effect === StatusEffects.POISON || effect === StatusEffects.BURN));
  }

  /** Apply a status effect. Returns false if the Pokémon is immune to it. */
  addStatusEffect(effect, sourceId = null) {
    if (!this.canReceiveStatus(effect)) {
      return false;
    }
    if (sourceId) this.statusSources[effect] = sourceId;
    if (effect === StatusEffects.BLEED) {
      const current = this.statusEffects.get(StatusEffects.BLEED) || 0;
      // Stacks up to 3
      this.statusEffects.set(StatusEffects.BLEED, Math.min(3, current + 1));
    } else {
      this.statusEffects.set(effect, 1);
    }
    return true;
  }

  removeStatusEffect(effect) {
    this.statusEffects.delete(effect);
    delete this.statusSources[effect];
  }

  clearAllStatusEffects() {
    this.statusEffects.clear();
    this.statusSources = {};
  }

  /**
   * Resolves status effects that trigger during Upkeep Phase:
   * - Bleed: 1 damage; stacks up to 3
   * - Burn: 1 damage
   * - Poison: 1 damage
   * @returns {number} total upkeep status damage taken
   */
  resolveUpkeepStatusDamage(extra = {}) {
    let totalDamage = 0;

    if (this.hasStatusEffect(StatusEffects.BLEED)) {
      totalDamage += this.getStatusStacks(StatusEffects.BLEED) + (extra[StatusEffects.BLEED] || 0);
    }
    if (this.hasStatusEffect(StatusEffects.BURN)) {
      totalDamage += 1;
    }
    if (this.hasStatusEffect(StatusEffects.POISON)) {
      totalDamage += 1 + (extra[StatusEffects.POISON] || 0);
    }

    if (totalDamage > 0) {
      this.takeDamage(totalDamage);
    }

    return totalDamage;
  }

  // --- Tokens ---
  hasToken(tokenType) {
    return (this.tokens.get(tokenType) || 0) > 0;
  }

  getTokenCount(tokenType) {
    return this.tokens.get(tokenType) || 0;
  }

  addToken(tokenType) {
    const current = this.tokens.get(tokenType) || 0;
    this.tokens.set(tokenType, current + 1);
  }

  consumeToken(tokenType) {
    const current = this.tokens.get(tokenType) || 0;
    if (current > 0) {
      if (current === 1) {
        this.tokens.delete(tokenType);
      } else {
        this.tokens.set(tokenType, current - 1);
      }
      return true;
    }
    return false;
  }

  // --- Leveling System ---
  getTotalStatPoints() {
    return (
      this.stats[StatTypes.ATTACK] +
      this.stats[StatTypes.SPECIAL_ATTACK] +
      this.stats[StatTypes.DEFENSE] +
      this.stats[StatTypes.SPECIAL_DEFENSE]
    );
  }

  /**
   * Level up the Pokémon.
   * - Max cap: Level 8
   * - Heals 3 HP (cannot exceed max HP cap)
   * - Stat points: Levels 1-4 grant 2 stat points; Levels 5-8 grant 1 stat point.
   * - Max total stat points: 12. Each stat capped at 6.
   *
   * @param {Array<string>} statAllocations - List of stat names to increase
   */
  levelUp(statAllocations = []) {
    if (this.level >= Rules.MAX_LEVEL) {
      throw new Error(`Already at maximum level (${Rules.MAX_LEVEL})`);
    }

    const nextLevel = this.level + 1;
    const statPointsGranted = nextLevel <= 4 ? 2 : 1;

    if (statAllocations.length !== statPointsGranted) {
      throw new Error(
        `Level ${nextLevel} requires exactly ${statPointsGranted} stat point allocation(s), but received ${statAllocations.length}`
      );
    }

    // Validate allocations against individual cap (6) and total cap (12)
    const proposedStats = { ...this.stats };
    for (const statName of statAllocations) {
      if (!Object.values(StatTypes).includes(statName)) {
        throw new Error(`Invalid stat name: ${statName}`);
      }
      if (proposedStats[statName] + 1 > Rules.MAX_STAT_VALUE) {
        throw new Error(`Stat ${statName} cannot exceed cap of ${Rules.MAX_STAT_VALUE}`);
      }
      proposedStats[statName] += 1;
    }

    const proposedTotal = Object.values(proposedStats).reduce((a, b) => a + b, 0);
    if (proposedTotal > Rules.MAX_TOTAL_STAT_POINTS) {
      throw new Error(`Total stat points cannot exceed ${Rules.MAX_TOTAL_STAT_POINTS}`);
    }

    // Apply changes
    this.level = nextLevel;
    this.stats = proposedStats;
    this.heal(Rules.LEVEL_UP_HEAL_HP);

    return {
      newLevel: this.level,
      healed: Rules.LEVEL_UP_HEAL_HP,
      stats: { ...this.stats }
    };
  }

  /**
   * Level up but keep the earned stat points unspent (they are spent later, one at a time,
   * with allocateStatPoint). Levels 1-4 grant 2 points, levels 5-8 grant 1. Heals 3 HP.
   */
  levelUpBanked() {
    if (this.level >= Rules.MAX_LEVEL) {
      throw new Error(`Already at maximum level (${Rules.MAX_LEVEL})`);
    }
    this.level += 1;
    const granted = this.level <= 4 ? 2 : 1;
    this.statPoints += granted;
    const healed = this.heal(Rules.LEVEL_UP_HEAL_HP);
    return { newLevel: this.level, statPointsGranted: granted, healed };
  }

  /** Spend 1 banked stat point on a stat (max 6 each, 12 in total). */
  allocateStatPoint(statName) {
    if (!Object.values(StatTypes).includes(statName)) {
      throw new Error(`Invalid stat name: ${statName}`);
    }
    if (this.statPoints <= 0) {
      throw new Error('No stat points to spend. Level up to earn more.');
    }
    if (this.stats[statName] + 1 > Rules.MAX_STAT_VALUE) {
      throw new Error(`Stat ${statName} cannot exceed cap of ${Rules.MAX_STAT_VALUE}`);
    }
    if (this.getTotalStatPoints() + 1 > Rules.MAX_TOTAL_STAT_POINTS) {
      throw new Error(`Total stat points cannot exceed ${Rules.MAX_TOTAL_STAT_POINTS}`);
    }
    this.stats[statName] += 1;
    this.statPoints -= 1;
    return this.stats[statName];
  }

  // --- Passives ---
  /**
   * Charizard (Blaze): When at or below 1/4 of its STARTING health (5 of 20),
   * Fire moves deal extra 2 damage. (Not 1/4 of the capped max HP of 30.)
   */
  /** HP at or below which Blaze is active: 1/4 of the starting HP. */
  getBlazeThreshold() {
    return this.startingHp / 4;
  }

  isBlazeActive() {
    return !this.passiveOff && this.name === PokemonNames.CHARIZARD && this.hp <= this.startingHp / 4;
  }

  /**
   * Pikachu (Lightning Rod):
   * Record move used. When 3 Electric moves are used in a row, Special Attack increases by 4 points for the 4th attack.
   */
  recordMoveForLightningRod(card) {
    if (this.name !== PokemonNames.PIKACHU || this.passiveOff) return;

    if (card?.element === Elements.ELECTRIC) {
      this.consecutiveElectricMoves += 1;
      if (this.consecutiveElectricMoves === 3) {
        this.lightningRodActive = true;
      }
    } else {
      this.consecutiveElectricMoves = 0;
      this.lightningRodActive = false;
    }
  }

  consumeLightningRodBonus() {
    if (this.lightningRodActive && !this.passiveOff) {
      this.lightningRodActive = false;
      this.consecutiveElectricMoves = 0;
      return true;
    }
    return false;
  }
}

module.exports = Pokemon;
