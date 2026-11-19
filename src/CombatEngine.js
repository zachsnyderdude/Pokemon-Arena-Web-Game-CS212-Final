/**
 * Combat & Damage Calculation Engine
 * Implements Section 6, 8, 9, 10 of SPECS.md
 *
 * What each move card's Effect text does lives in CardEffects.js; optional choices (Rocky Helmet,
 * Ember's "choose their defense", Knock Off ...) are described in Options.js.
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
const { getTypingModifier } = require('./TypeChart');
const Fx = require('./CardEffects');
const { OPTION_COSTS, optionCost, cleanOptions } = require('./Options');

const tokenLabel = (t) => t.split('_').map(w => w[0] + w.slice(1).toLowerCase()).join(' ');

class CombatEngine {
  /**
   * Determine typing relationship (+2 Enhanced, -2 Weakened, 0 Neutral)
   * @param {string} attackElement
   * @param {string} defenderElement
   * @returns {number}
   */
  static getTypingModifier(attackElement, defenderElement) {
    return getTypingModifier(attackElement, defenderElement);
  }

  /**
   * The AP an attack really costs right now: its AP cost, minus Choice Scarf / Agility / Throat Chop
   * discounts, +1 while Paralysed, +1 with Lagging Tail (Held), +2 after Spite.
   */
  static getAttackApCost(attackerPlayer, attackCard) {
    return Fx.attackCostParts(attackerPlayer, attackCard).cost;
  }

  /**
   * Step 1 checks. Throws if the attack can't be declared; otherwise returns its AP cost
   * (the AP is paid when the attack resolves). `attackOptions` are the attacker's optional choices
   * (Options.js): their AP / EP is checked too.
   */
  static validateAttack({ attackerPlayer, attackCard, attackOptions = {} }) {
    const attackerPokemon = attackerPlayer.pokemon;
    const fx = attackerPlayer.fx;
    const opts = cleanOptions(attackOptions);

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

    // Restrictions left by earlier cards
    if (fx.thisTurn.noAttack) {
      throw new Error('You cannot attack this turn (an earlier move left you worn out).');
    }
    if (fx.thisTurn.forcedMove && fx.thisTurn.forcedMove !== attackCard.id) {
      const forced = attackerPlayer.mat.attackMoves.find(c => c.id === fx.thisTurn.forcedMove);
      if (forced) throw new Error(`Thunder Wave: you must attack with ${forced.name} this turn.`);
    }
    if (fx.thisTurn.headbutt && !opts.payHeadbutt) {
      throw new Error(`Headbutt: you cannot attack this turn unless you pay ${fx.thisTurn.headbutt.amount} AP.`);
    }

    const cost = this.getAttackApCost(attackerPlayer, attackCard);
    if (fx.thisTurn.noHeavyAttack && cost >= 5) {
      throw new Error('Dark Pulse: you cannot attack with moves that cost 5 or more AP this turn.');
    }
    const extra = optionCost(opts, ['forceDefense', 'heal', 'headbutt', 'payHeadbutt']);
    if (attackerPlayer.ap < cost + extra.ap) {
      throw new Error(extra.ap
        ? `Not enough AP. The attack and your extra choices need ${cost + extra.ap} AP, you have ${attackerPlayer.ap} AP.`
        : `Not enough AP to declare attack. Requires ${cost} AP, has ${attackerPlayer.ap} AP.`);
    }
    if (opts.scopeLens) {
      const lens = attackerPlayer.hand.find(c => c.id === 'scopeLens');
      if (!lens) throw new Error('Scope Lens is not in your hand.');
      if (attackerPlayer.ep < lens.epCost) throw new Error(`Scope Lens costs ${lens.epCost} EP.`);
      if (attackerPlayer.itemsUsedThisTurn >= 1) throw new Error('Only 1 item can be used each turn');
    }
    return cost;
  }

  /**
   * Step 2 checks for the defender's chosen defense card. Throws if it can't be used; otherwise
   * returns { cost, usedDefense }. Copy Cat uses the defense card the attacker last used and
   * costs 1 extra AP on top of that card's AP cost.
   */
  static validateDefense({ defenderPlayer, attackerPokemon, defenseCard, forcedDefenseId = null }) {
    const hasDefOnMat = defenderPlayer.mat.defenseMoves.some(c => c.id === defenseCard.id);
    if (!hasDefOnMat) {
      throw new Error(`Defense move ${defenseCard.name} is not on defender's active mat`);
    }
    if (defenderPlayer.fx.cannotDefend) {
      throw new Error('Taunt: you cannot use a defense move against this attack.');
    }
    if (forcedDefenseId && defenseCard.id !== forcedDefenseId) {
      const forced = defenderPlayer.mat.defenseMoves.find(c => c.id === forcedDefenseId);
      throw new Error(`Ember: you must defend with ${forced ? forced.name : 'the chosen move'}.`);
    }

    const { card: usedDefense, copied } = Fx.resolveUsedDefense(defenseCard, attackerPokemon);
    if (!usedDefense) {
      throw new Error('Copy Cat has no defense card to copy: the opponent has not used one yet');
    }

    const cost = Fx.defenseCostParts(defenderPlayer, usedDefense, { attackerPokemon, copied }).cost;
    if (defenderPlayer.ap < cost) {
      throw new Error(`Not enough AP to play defense card. Requires ${cost} AP, has ${defenderPlayer.ap} AP.`);
    }
    return { cost, usedDefense };
  }

  /** The defender's optional choices (Rocky Helmet, Escape Rope, Knock Off): are they allowed and affordable? */
  static validateDefenderOptions({ defenderPlayer, defenseApCost = 0, options = {} }) {
    const opts = cleanOptions(options);
    const extra = optionCost(opts, ['rockyHelmet', 'payKnockOff']);
    if (opts.rockyHelmet && !(defenderPlayer.heldItem && defenderPlayer.heldItem.card.id === 'rockyHelmet')) {
      throw new Error('You are not holding Rocky Helmet.');
    }
    if (defenderPlayer.ap < defenseApCost + extra.ap) {
      throw new Error(`Not enough AP. Your defense and extra choices need ${defenseApCost + extra.ap} AP, you have ${defenderPlayer.ap} AP.`);
    }
    if (opts.escapeRope) {
      const rope = defenderPlayer.hand.find(c => c.id === 'escapeRope');
      if (!rope) throw new Error('Escape Rope is not in your hand.');
      if (defenderPlayer.ep < rope.epCost) throw new Error(`Escape Rope costs ${rope.epCost} EP.`);
    }
  }

  /**
   * Calculates and executes a single attack following the strict 8-step combat sequence.
   *
   * @param {object} params
   * @param {Player} params.attackerPlayer
   * @param {Player} params.defenderPlayer
   * @param {Card} params.attackCard
   * @param {Card} [params.defenseCard] optional defense card chosen by defender
   * @param {object} [params.options] the defender's optional choices (rockyHelmet, escapeRope, payKnockOff, cure)
   *                 and payUmbreonSynchronizeCost: whether the attacker pays 3 EP to avoid Synchronize
   * @param {object} [params.attackOptions] the attacker's optional choices (forceDefense, heal, headbutt, scopeLens ...)
   * @param {object} [params.env] { turn, log(text) } for card effects that need the turn number / play-by-play
   * @returns {object} Combat execution result report
   */
  static executeAttack({
    attackerPlayer,
    defenderPlayer,
    attackCard,
    defenseCard = null,
    options = {},
    attackOptions = {},
    env = {}
  }) {
    const A = attackerPlayer;
    const D = defenderPlayer;
    const attackerPokemon = A.pokemon;
    const defenderPokemon = D.pokemon;
    const aOpt = cleanOptions(attackOptions);
    const dOpt = cleanOptions(options);
    const environment = { turn: 0, log: () => {}, ...env };
    const effectLog = [];
    const log = (message) => { effectLog.push(message); environment.log(message); };

    // --- Step 1: Declare Attack ---
    const attackApCost = this.validateAttack({ attackerPlayer: A, attackCard, attackOptions: aOpt });
    A.ap -= attackApCost;
    A.attackApDiscount = 0;   // Choice Scarf / Agility are used up by the attack they discounted
    A.fx.spite = 0;           // Spite's extra AP was part of this attack's cost
    delete A.fx.thisTurn.forcedMove;
    delete A.fx.thisTurn.headbutt;

    // The attacker's optional choices
    for (const key of ['forceDefense', 'heal', 'headbutt', 'payHeadbutt']) {
      if (aOpt[key]) A.ap -= OPTION_COSTS[key].ap;
    }
    if (aOpt.payHeadbutt) {
      D.ap += OPTION_COSTS.payHeadbutt.ap;
      log(`${A.name} paid ${D.name} ${OPTION_COSTS.payHeadbutt.ap} AP to be allowed to attack.`);
    }
    if (aOpt.scopeLens) {
      const lens = A.hand.splice(A.hand.findIndex(c => c.id === 'scopeLens'), 1)[0];
      A.discardPile.push(lens);
      A.ep -= lens.epCost;
      A.itemsUsedThisTurn += 1;
      log(`${A.name} used Scope Lens.`);
    }

    // --- Step 2: Opponent Defends ---
    let defenseApCost = 0;
    let usedDefense = null;
    let blockValue = 0;

    if (defenseCard) {
      const check = this.validateDefense({ defenderPlayer: D, attackerPokemon, defenseCard });
      defenseApCost = check.cost;
      D.ap -= defenseApCost;
      usedDefense = check.usedDefense;
      blockValue = usedDefense.baseBlock || 0;
      defenderPokemon.lastDefenseCard = usedDefense;
      D.fx.spite = 0;           // Spite's extra AP was part of this defense's cost
      D.fx.repeatBall = false;  // Repeat Ball covers the next defense move used
    }
    D.fx.cannotDefend = false;  // Taunt only stops the defense of the attack it was waiting for

    // The defender's optional choices
    this.validateDefenderOptions({ defenderPlayer: D, defenseApCost: 0, options: dOpt });
    if (dOpt.rockyHelmet) D.ap -= OPTION_COSTS.rockyHelmet.ap;
    if (dOpt.payKnockOff) {
      D.ap -= OPTION_COSTS.payKnockOff.ap;
      A.ap += OPTION_COSTS.payKnockOff.ap;
      log(`${D.name} paid ${A.name} ${OPTION_COSTS.payKnockOff.ap} AP.`);
    }
    if (dOpt.escapeRope) {
      const rope = D.hand.splice(D.hand.findIndex(c => c.id === 'escapeRope'), 1)[0];
      D.discardPile.push(rope);
      D.ep -= rope.epCost;
      log(`${D.name} used Escape Rope!`);
    }

    // The context card effects work with (see CardEffects.js)
    const ctx = {
      A, D, Ap: attackerPokemon, Dp: defenderPokemon,
      attackCard, defenseCard, usedDefense,
      opt: { ...aOpt, ...dOpt },
      env: environment,
      attackApCost, defenseApCost,
      flags: {},
      baseDamage: attackCard.baseDamage,
      extraDamage: 0,
      blockBonus: 0,
      minDamage: 0,
      ignoreDefenderStat: false,
      ignoreAttackerStat: false,
      swapDefenderStats: false,
      typingModifier: 0,
      statModifier: 0,
      finalDamage: 0,
      reflected: 0,
      evaded: !!dOpt.escapeRope,
      log,
      give: (pokemon, token, n = 1) => {
        for (let i = 0; i < n; i++) pokemon.addToken(token);
        const owner = pokemon === attackerPokemon ? A : D;
        log(`${owner.name} gained ${n > 1 ? n + ' ' : 'a '}${tokenLabel(token)} token${n > 1 ? 's' : ''}.`);
      },
      inflict: (source, target, status) => Fx.inflictStatus(source, target, status, {
        log, paySynchronize: !!options.payUmbreonSynchronizeCost, queueSync: environment.queueSync
      }),
      recoil: (player, n) => {
        const taken = player.pokemon.takeDamage(n);
        log(`${player.name} takes ${taken} damage.`);
      }
    };

    // --- Step 3: Base Damage ---
    // Lagging Tail (Held): attack moves deal +1 extra damage
    const heldBonus = A.heldItem?.card.id === 'laggingTail' ? 1 : 0;

    // --- Step 4: Apply Typing & Passive Boosts ---
    let typingModifier = this.getTypingModifier(attackCard.element, defenderPokemon.type);
    // Air Balloon: the attack this turn has the type advantage
    if (A.fx.airBalloon) typingModifier = Rules.TYPE_ADVANTAGE_MODIFIER;

    // Sleep: "Attacks from an asleep Pokémon cannot benefit from Typing advantages"
    if (attackerPokemon.hasStatusEffect(StatusEffects.SLEEP) && typingModifier > 0) {
      typingModifier = 0;
    }
    ctx.typingModifier = typingModifier;
    // Scope Lens: "If you have a type advantage, deal 2 extra damage on top of Enhanced"
    if (aOpt.scopeLens && typingModifier > 0) ctx.extraDamage += 2;

    // Charizard (Blaze): "When at or below 1/4 of health, all Fire Type moves deal an extra 2 damage."
    let blazeBonus = 0;
    if (attackerPokemon.isBlazeActive() && attackCard.element === Elements.FIRE) {
      blazeBonus = 2;
    }

    // The cards' own "before damage" effects (replace base damage, extra damage, ignore stats ...)
    const attackEffect = Fx.attackEffect(attackCard);
    const defenseEffect = Fx.defenseEffect(usedDefense);
    if (attackEffect && attackEffect.before) attackEffect.before(ctx);
    if (defenseEffect && defenseEffect.before) defenseEffect.before(ctx);

    // --- Step 5: Apply Stat Bonuses ---
    // Pikachu Lightning Rod (+4 Special Attack bonus on 4th attack) and Charge Beam (+4 until the next attack)
    let bonusSpecialAttack = 0;
    if (attackerPokemon.consumeLightningRodBonus()) {
      bonusSpecialAttack += 4;
    }
    if (A.fx.spAtkBoost) {
      bonusSpecialAttack += A.fx.spAtkBoost;
      A.fx.spAtkBoost = 0;
    }

    const isSpecialAttack = attackCard.subType === MoveSubTypes.SPECIAL_ATTACK;
    const attackerStats = {
      ...attackerPokemon.stats,
      [StatTypes.SPECIAL_ATTACK]: Math.min(
        Rules.MAX_STAT_VALUE,
        attackerPokemon.stats[StatTypes.SPECIAL_ATTACK] + bonusSpecialAttack
      )
    };
    // Light Screen / Overheat (defender) and Snarl (attacker): the Sp Atk bonus does not apply
    if (isSpecialAttack && (ctx.ignoreAttackerStat || A.fx.thisTurn.noSpAtkBonus)) {
      attackerStats[StatTypes.SPECIAL_ATTACK] = 0;
    }
    const defenderStats = { ...defenderPokemon.stats };
    if (ctx.swapDefenderStats) {   // Foul Play
      defenderStats[StatTypes.DEFENSE] = defenderPokemon.stats[StatTypes.SPECIAL_DEFENSE];
      defenderStats[StatTypes.SPECIAL_DEFENSE] = defenderPokemon.stats[StatTypes.DEFENSE];
    }
    if (ctx.ignoreDefenderStat) {  // Shadow Ball / Swift
      defenderStats[StatTypes.DEFENSE] = 0;
      defenderStats[StatTypes.SPECIAL_DEFENSE] = 0;
    }

    const statModifier = StatCalculator.calculateNetStatModifier({
      moveSubType: attackCard.subType,
      attacker: { stats: attackerStats, hasStatusEffect: (eff) => attackerPokemon.hasStatusEffect(eff) },
      defender: { stats: defenderStats }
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
    // A move that prints no damage (a status move) deals no damage at all, not even from stats.
    const dealsDamage = ctx.baseDamage > 0;
    const totalBlock = Math.max(0, blockValue + ctx.blockBonus + defenseTokenModifier);
    const cardDamageBeforeBlock = dealsDamage
      ? Math.max(0, ctx.baseDamage + typingModifier + blazeBonus + attackTokenModifier + heldBonus + ctx.extraDamage)
      : 0;
    const effectiveCardDamage = Math.max(0, cardDamageBeforeBlock - totalBlock);

    // --- Step 8: Final Damage ---
    // "Add the calculated stat damage to the card's total damage, then deduct that total from the defender's HP."
    // "Stats never reduce base damage, and the maximum bonus applied by stats is +4 or -4."
    ctx.statModifier = dealsDamage ? statModifier : 0;
    ctx.finalDamage = dealsDamage ? Math.max(0, effectiveCardDamage + statModifier) : 0;

    // Cards that change the final damage (Aerial Ace, Confuse Ray, Quick Attack's minimum), then Escape Rope
    if (attackEffect && attackEffect.modifyFinal) attackEffect.modifyFinal(ctx);
    if (defenseEffect && defenseEffect.modifyFinal) defenseEffect.modifyFinal(ctx);
    if (ctx.minDamage && dealsDamage) ctx.finalDamage = Math.max(ctx.finalDamage, ctx.minDamage);
    if (ctx.evaded) ctx.finalDamage = 0;
    let finalDamage = ctx.finalDamage;

    // Focus Sash (Held): a hit that would reduce you to 0 HP leaves you on 1 HP, then it is discarded
    let focusSashUsed = false;
    let dealt = finalDamage;
    if (D.heldItem?.card.id === 'focusSash' && dealt >= defenderPokemon.hp && defenderPokemon.hp > 0) {
      dealt = defenderPokemon.hp - 1;
      D.discardHeldItem();
      focusSashUsed = true;
    }

    // Apply damage to defender HP
    defenderPokemon.takeDamage(dealt);
    finalDamage = dealt;
    ctx.finalDamage = dealt;

    // Section 3: "Dealing damage grants 1 EP."
    if (finalDamage > 0) {
      A.ep += Rules.DAMAGE_DEALT_EP_GAIN;
    }

    // Shell Bell (Held): after dealing 3 or more damage, heal 1 HP
    if (finalDamage >= 3 && A.heldItem?.card.id === 'shellBell') {
      attackerPokemon.heal(1);
    }
    D.fx.lastDamageTaken = finalDamage;
    A.fx.turnDamageDealt += finalDamage;

    // --- Step 9: Resolve Effects & Passives ---
    // Record last move used
    attackerPokemon.lastMoveUsed = attackCard.id;
    A.attacksPerformedThisTurn += 1;

    // Pikachu Lightning Rod tracking
    attackerPokemon.recordMoveForLightningRod(attackCard);

    // Gengar Cursed Body: "When an opponent attacks Gengar, they cannot use the same attack move two turns in a row."
    if (defenderPokemon.name === PokemonNames.GENGAR && !defenderPokemon.passiveOff) {
      attackerPokemon.cursedMoveId = attackCard.id;
    }

    // Legacy flag-based effects (status infliction, tokens)
    let inflictedStatus = null;
    if (attackCard.effects?.inflictStatus) {
      inflictedStatus = attackCard.effects.inflictStatus;
      ctx.inflict(A, D, inflictedStatus);
    }
    if (attackCard.effects?.grantToken) {
      attackerPokemon.addToken(attackCard.effects.grantToken);
    }

    // The cards' own "after damage" effects. They still see the PREVIOUS move in fx.
    if (attackEffect && attackEffect.after) attackEffect.after(ctx);
    if (defenseEffect && defenseEffect.after) defenseEffect.after(ctx);

    // Rocky Helmet (Held): the defender paid 1 AP to deal 1 damage to the attacker
    if (dOpt.rockyHelmet) {
      const taken = attackerPokemon.takeDamage(1);
      log(`Rocky Helmet deals ${taken} damage to ${A.name}.`);
    }

    // Remember what was used (for Round, Razor Wind, Wild Charge, Fire Blast ...)
    A.fx.lastAttack = { id: attackCard.id, element: attackCard.element, turn: environment.turn };
    A.fx.lastMove = { id: attackCard.id, element: attackCard.element };
    if (usedDefense) {
      D.fx.lastDefense = { id: usedDefense.id, element: usedDefense.element };
      D.fx.lastMove = { id: usedDefense.id, element: usedDefense.element };
    }
    A.fx.airBalloon = false;

    return {
      baseDamage: ctx.baseDamage,
      typingModifier,
      blazeBonus,
      heldBonus,
      focusSashUsed,
      statModifier: ctx.statModifier,
      blockValue: totalBlock,
      attackTokenModifier,
      defenseTokenModifier,
      cardDamage: effectiveCardDamage,
      finalDamage,
      attackerApSpent: attackApCost,
      defenderApSpent: defenseApCost,
      attackerEpGained: finalDamage > 0 ? Rules.DAMAGE_DEALT_EP_GAIN : 0,
      inflictedStatus,
      evaded: ctx.evaded,
      effectLog,
      defenderRemainingHp: defenderPokemon.hp,
      isDefenderFainted: defenderPokemon.isFainted()
    };
  }
}

module.exports = CombatEngine;
