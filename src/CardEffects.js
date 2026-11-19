/**
 * Card effects: what the Effect text printed on each move card actually does.
 *
 * Every attack / defense card in public/assets/cards.json has a handler here, keyed by card id.
 * The printed card text is the rule: where it differs from SPECS.md, the card wins. Where the text
 * is open to more than one reading, the choice made is written next to the handler.
 *
 * Handlers get a combat context `c` (built by CombatEngine.executeAttack) and may use these hooks:
 *
 *   before(c)       after the defense is paid, before damage is worked out. May change
 *                   c.baseDamage, c.extraDamage, c.blockBonus, c.minDamage, c.ignoreDefenderStat,
 *                   c.ignoreAttackerStat and c.swapDefenderStats.
 *   modifyFinal(c)  after the final damage is worked out (c.finalDamage), before it is dealt.
 *   after(c)        after the damage has been dealt (c.finalDamage is what was really dealt):
 *                   status effects, tokens, healing, recoil, "next turn" restrictions ...
 *   cost(...)       (attack cards only) AP cost change.
 *
 * `c` has: A / D (attacking / defending Player), Ap / Dp (their Pokémon), attackCard, usedDefense,
 * opt (the options both players chose, see Options.js), env ({ turn, log }), and helpers
 * c.inflict(source, target, status), c.give(pokemon, token, n), c.log(text).
 *
 * Whatever was used last is remembered on `player.fx` (see newFx) so cards like Round, Razor Wind or
 * Wild Charge can ask "was I used again?". The hooks run BEFORE fx is updated, so fx still describes
 * the previous move.
 */

const { Rules, StatusEffects: S, Tokens: T, Elements: E, PokemonNames, StatTypes, MoveSubTypes } = require('./Constants');
const { getTypingModifier } = require('./TypeChart');

/** Fresh per-player tracking of card effects (lives on Player.fx). */
function newFx() {
  return {
    lastMove: null,          // { id, element } of the last attack OR defense move used
    lastAttack: null,        // { id, element, turn } of the last attack move used
    lastDefense: null,       // { id, element } of the last defense move used (Copy Cat: the copied card)
    lastDamageTaken: 0,      // damage received the last time this player was attacked
    turnDamageDealt: 0,      // damage dealt with attacks during this player's current turn
    lastTurnDamageDealt: 0,  // damage dealt with attacks during this player's previous turn
    nextTurn: {},            // restrictions that start on this player's next turn
    thisTurn: {},            // restrictions that apply during this player's current turn
    spAtkBoost: 0,           // Charge Beam: Sp Atk raised until the next attack
    spite: 0,                // Spite: extra AP on the next attack or defense
    repeatBall: false,       // Repeat Ball: the next defense may be cheaper
    airBalloon: false,       // Air Balloon: the attack this turn has the type advantage
    cannotDefend: false,     // Taunt (Gengar): cannot use a defense move the next time attacked
    perishArmed: false,      // Perish Song: the next use makes everyone lose AP
    counters: { round: 0, toxicSpikes: 0 }
  };
}

const STATUS_NAME = {
  [S.BLEED]: 'Bleed', [S.BURN]: 'Burn', [S.PARALYSIS]: 'Paralysis', [S.FROZEN]: 'Frozen',
  [S.POISON]: 'Poison', [S.CONFUSION]: 'Confusion', [S.SLEEP]: 'Sleep'
};
const statusName = (s) => STATUS_NAME[s] || s;
const statusList = (pokemon) => [...pokemon.statusEffects.keys()];
const hasAnyStatus = (pokemon) => pokemon.statusEffects.size > 0;
const hasAnyTokenOrStatus = (pokemon) => hasAnyStatus(pokemon) || pokemon.tokens.size > 0;

const isPhysical = (card) => card.subType === MoveSubTypes.ATTACK;
const lastWas = (record, id) => !!record && record.id === id;

/** Raise a stat by up to n points (max 6 in a stat, 12 in total). Returns the points gained. */
function raiseStat(pokemon, stat, n) {
  let gained = 0;
  for (let i = 0; i < n; i++) {
    if (pokemon.stats[stat] >= Rules.MAX_STAT_VALUE) break;
    if (pokemon.getTotalStatPoints() >= Rules.MAX_TOTAL_STAT_POINTS) break;
    pokemon.stats[stat] += 1;
    gained += 1;
  }
  return gained;
}

/**
 * Apply a status effect from `source` to `target`, honouring Safety Goggles (immune to Poison and
 * Burn) and Umbreon's Synchronize (the one who inflicted it gets it too, unless they pay 3 EP).
 * Inside a game, Synchronize becomes a question for that player (queueSync -> GameState.pendingSync).
 * @returns {boolean} true if the target received the status
 */
function inflictStatus(source, target, status, { log = () => {}, paySynchronize = false, queueSync = null } = {}) {
  const pk = target.pokemon;
  if (!pk.addStatusEffect(status, source.id)) {
    log(`${target.name} is immune to ${statusName(status)}.`);
    return false;
  }
  log(`${target.name} is now affected by ${statusName(status)}.`);
  if (pk.name === PokemonNames.UMBREON && !pk.passiveOff && source !== target) {
    if (queueSync) {
      // The game asks the player who inflicted it: pay 3 EP, or receive the same status effect
      queueSync({ playerId: source.id, umbreonId: target.id, status });
    } else if (paySynchronize && source.ep >= 3) {
      source.ep -= 3;
      log(`${source.name} paid 3 EP to avoid Synchronize.`);
    } else if (source.pokemon.addStatusEffect(status, target.id)) {
      log(`Synchronize: ${source.name} is affected by ${statusName(status)} too.`);
    }
  }
  return true;
}

// ───────────────────────────── attack cards ─────────────────────────────

const ATTACK = {
  // ── Charizard ──
  airCutter: {
    before: (c) => { if (c.D.ep > 5) c.baseDamage = 4; }
  },
  airSlash: {
    after: (c) => { if (c.typingModifier > 0) c.inflict(c.A, c.D, S.BLEED); }
  },
  dragonClaw: {
    // "when dealing damage": only if the attack did damage
    after: (c) => {
      if (c.finalDamage > 0 && (c.Dp.tokens.has(T.DEFENSE_BOOST) || c.Dp.tokens.has(T.ATTACK_BOOST))) {
        c.Dp.tokens.delete(T.DEFENSE_BOOST);
        c.Dp.tokens.delete(T.ATTACK_BOOST);
        c.log('All Defense and Attack Boost tokens were removed from the target.');
      }
    }
  },
  ember: {
    // The optional "spend 2 AP to choose the target's defense move" is the option `forceDefense` (Options.js)
  },
  fireBlast: {
    // "a Flying type move before this move": the move used most recently (attack or defense) was Flying
    after: (c) => { if (c.A.fx.lastMove && c.A.fx.lastMove.element === E.FLYING) c.inflict(c.A, c.D, S.BURN); }
  },
  fireSpin: {
    after: (c) => {
      if (c.opt.heal) {
        const healed = c.Ap.heal(2);
        c.log(healed ? `${c.A.name} healed ${healed} HP.` : `${c.A.name} could not heal.`);
      }
    }
  },
  flameCharge: {
    after: (c) => c.give(c.Ap, T.ATTACK_BOOST, 3)
  },
  flamethrower: {
    before: (c) => { if (c.Dp.hasStatusEffect(S.BURN)) c.baseDamage = 4; }
  },
  heatWave: {
    after: (c) => {
      const mat = [...c.D.mat.attackMoves, ...c.D.mat.defenseMoves];
      if (mat.some(card => card.element === E.GRASS)) c.inflict(c.A, c.D, S.BURN);
    }
  },
  hurricane: {
    before: (c) => { c.flags.targetHadEffects = hasAnyTokenOrStatus(c.Dp); },
    after: (c) => { if (c.flags.targetHadEffects) c.inflict(c.A, c.D, S.CONFUSION); }
  },

  // ── Gengar ──
  acidSpray: {
    // "the target successfully dealt 3 or more damage last turn": the target's own previous turn
    after: (c) => { if (c.D.fx.lastTurnDamageDealt >= 3) c.inflict(c.A, c.D, S.POISON); }
  },
  darkPulse: {
    after: (c) => { if (c.finalDamage >= 4) c.A.fx.nextTurn.noHeavyAttack = true; }
  },
  hex: {
    before: (c) => { if (hasAnyStatus(c.Dp)) c.baseDamage = 4; }
  },
  lick: {
    // "If the user defended with a Normal type move": the user's most recent defense move
    after: (c) => { if (c.A.fx.lastDefense && c.A.fx.lastDefense.element === E.NORMAL) c.inflict(c.A, c.D, S.PARALYSIS); }
  },
  poisonJab: {
    // "did damage with your Atk stat": the Atk stat added extra damage (net stat bonus above 0)
    after: (c) => { if (c.statModifier > 0) c.inflict(c.A, c.D, S.POISON); }
  },
  shadowBall: {
    before: (c) => { c.ignoreDefenderStat = true; }
  },
  shadowClaw: {
    // "3 or less AP remaining": counted after the target has paid for its defense
    before: (c) => { if (c.D.ap <= 3) c.extraDamage += 2; }
  },
  shadowPunch: {
    before: (c) => { if (c.Dp.stats[StatTypes.DEFENSE] === 0) c.baseDamage = 3; }
  },
  sludgeBomb: {
    after: (c) => { if (c.typingModifier > 0) c.inflict(c.A, c.D, S.POISON); }
  },
  sludgeWave: {
    before: (c) => { c.flags.targetPoisoned = c.Dp.hasStatusEffect(S.POISON); },
    after: (c) => {
      if (c.flags.targetPoisoned) { c.give(c.Ap, T.AP_BOOST); c.give(c.Ap, T.EP_BOOST); }
    }
  },

  // ── Pikachu ──
  agility: {
    after: (c) => { c.A.attackApDiscount += 1; c.log(`${c.A.name}'s next attack costs 1 less AP.`); }
  },
  chargeBeam: {
    // The boost lasts "until your next attack", so that next attack is the one that gets it
    after: (c) => {
      if (lastWas(c.A.fx.lastAttack, 'chargeBeam')) return;   // "Cannot use this effect twice in a row"
      c.A.fx.spAtkBoost = 4;
      c.log(`${c.A.name}'s Sp Atk is raised by 4 until the next attack.`);
    }
  },
  electroBall: {
    before: (c) => { if (c.Ap.stats[StatTypes.SPECIAL_ATTACK] > c.Dp.stats[StatTypes.SPECIAL_ATTACK]) c.extraDamage += 1; }
  },
  ironTail: {
    after: (c) => { if (c.Dp.hasStatusEffect(S.PARALYSIS)) c.give(c.Dp, T.DEFENSE_DRAIN); }
  },
  nuzzle: {
    // Prints no damage: it paralyzes. A target that is already paralyzed takes 2 damage instead.
    before: (c) => {
      c.flags.alreadyParalyzed = c.Dp.hasStatusEffect(S.PARALYSIS);
      if (c.flags.alreadyParalyzed) c.baseDamage = 2;
    },
    after: (c) => { if (!c.flags.alreadyParalyzed) c.inflict(c.A, c.D, S.PARALYSIS); }
  },
  playRough: {
    after: (c) => {
      if (lastWas(c.A.fx.lastAttack, 'playRough')) return;   // "Cannot use this ability twice in a row"
      if (c.Dp.stats[StatTypes.ATTACK] >= 2) c.give(c.Dp, T.ATTACK_DRAIN, 2);
    }
  },
  spark: {
    before: (c) => { if (c.Dp.stats[StatTypes.ATTACK] === 0) c.baseDamage = 3; }
  },
  thunderbolt: {
    before: (c) => { if (!c.Dp.hasStatusEffect(S.PARALYSIS)) c.extraDamage += 2; }
  },
  voltSwitch: {
    after: (c) => { c.give(c.Ap, T.AP_BOOST); c.A.drawCard(); c.log(`${c.A.name} drew a card.`); }
  },
  voltTackle: {
    // Paralyzed target: full 4 damage and 2 recoil. Otherwise only 2 damage, and the target is paralyzed.
    before: (c) => {
      c.flags.targetParalyzed = c.Dp.hasStatusEffect(S.PARALYSIS);
      if (!c.flags.targetParalyzed) c.baseDamage = 2;
    },
    after: (c) => {
      if (c.flags.targetParalyzed) c.recoil(c.A, 2);
      else c.inflict(c.A, c.D, S.PARALYSIS);
    }
  },

  // ── Umbreon ──
  bite: { after: (c) => c.give(c.Dp, T.AP_DRAIN) },
  crunch: { after: (c) => c.give(c.Dp, T.DEFENSE_DRAIN) },
  foulPlay: {
    before: (c) => { c.swapDefenderStats = true; }
  },
  gigaImpact: {
    after: (c) => {
      if (c.finalDamage >= 4) {
        c.give(c.Ap, T.DEFENSE_BOOST);
        c.A.fx.nextTurn.noAttack = true;
      }
    }
  },
  hyperVoice: {
    after: (c) => { c.give(c.Ap, T.AP_DRAIN); c.give(c.Ap, T.EP_DRAIN); }
  },
  knockOff: {
    // Prints 1 damage. The target may pay 3 AP (option `payKnockOff`); if it doesn't, it takes 3 instead.
    before: (c) => { if (!c.opt.payKnockOff) c.baseDamage = 3; }
  },
  razorWind: {
    after: (c) => { if (lastWas(c.A.fx.lastAttack, 'razorWind')) c.inflict(c.A, c.D, S.BLEED); }
  },
  snarl: {
    after: (c) => {
      if (lastWas(c.A.fx.lastAttack, 'snarl')) return;   // "Cannot use this ability two turns in a row"
      c.D.fx.nextTurn.noSpAtkBonus = true;
    }
  },
  throatChop: {
    cost: ({ player }) => (player.fx.lastDamageTaken > 2 ? -2 : 0)
  },
  toxic: {
    after: (c) => c.inflict(c.A, c.D, S.POISON)
  },

  // ── General ──
  headbutt: {
    // Option `headbutt`: 3 extra AP. The target then cannot attack next turn unless it pays 3 AP back.
    after: (c) => {
      if (c.opt.headbutt) c.D.fx.nextTurn.headbutt = { to: c.A.id, amount: 3 };
    }
  },
  hyperBeam: {
    after: (c) => { if (c.finalDamage >= 5) c.A.fx.nextTurn.noAttack = true; }
  },
  psychoShift: {
    // The attacker picks 1 of their own status effects (option `psychoShift`, default: the first)
    after: (c) => {
      if (lastWas(c.A.fx.lastAttack, 'psychoShift')) return;   // "Cannot use this ability two turns in a row"
      const mine = statusList(c.Ap);
      if (mine.length === 0) return;
      const chosen = mine.includes(c.opt.psychoShift) ? c.opt.psychoShift : mine[0];
      if (!c.Dp.canReceiveStatus(chosen)) {
        c.log(`${c.D.name} is immune to ${statusName(chosen)}.`);
        return;
      }
      c.Ap.removeStatusEffect(chosen);
      c.inflict(c.A, c.D, chosen);
    }
  },
  quickAttack: {
    before: (c) => { c.minDamage = 1; }
  },
  round: {
    // Used again on the very next turn: +1 damage each time, up to 5 damage in total
    before: (c) => {
      const prev = c.A.fx.lastAttack;
      const streak = lastWas(prev, 'round') && prev.turn === c.env.turn - 2 ? c.A.fx.counters.round + 1 : 0;
      c.A.fx.counters.round = streak;
      c.baseDamage = Math.min(5, c.baseDamage + streak);
    }
  },
  scratch: {
    after: (c) => { if (c.finalDamage > 1) c.inflict(c.A, c.D, S.BLEED); }
  },
  sonicBoom: {
    after: (c) => { if (c.A.fx.lastAttack && c.A.fx.lastAttack.element === E.NORMAL) c.inflict(c.A, c.D, S.CONFUSION); }
  },
  spitUp: {
    before: (c) => { if (hasAnyStatus(c.Ap)) c.extraDamage += 2; }
  },
  swift: {
    before: (c) => { c.ignoreDefenderStat = true; }
  },
  tackle: {
    // "extra damage with your Atk stat": the Atk stat added extra damage (net stat bonus above 0)
    after: (c) => { if (c.statModifier > 0) c.give(c.Ap, T.EP_BOOST); }
  },
  takeDown: {
    after: (c) => c.recoil(c.A, 2)
  }
};

// ───────────────────────────── defense cards ─────────────────────────────

const DEFENSE = {
  // ── Charizard ──
  aerialAce: {
    // "Reduce the incoming damage by 1": taken off the final damage
    modifyFinal: (c) => { if (c.attackApCost >= 5) c.finalDamage = Math.max(0, c.finalDamage - 1); }
  },
  blastBurn: {
    // Costs 4 AP instead of 6 with a type advantage over the attacker (see defenseCostParts)
  },
  dragonPulse: {
    after: (c) => c.recoil(c.A, 1)
  },
  fly: {
    // "use your Defense stat to defend": the attack is a physical one, so the Defense stat is the one that applies
    after: (c) => { if (isPhysical(c.attackCard)) c.give(c.Dp, T.AP_BOOST); }
  },
  overheat: {
    before: (c) => { c.ignoreAttackerStat = true; }
  },
  willOWisp: {
    // "physical contact": the attack is a physical (Atk) move
    after: (c) => { if (isPhysical(c.attackCard)) c.inflict(c.D, c.A, S.BURN); }
  },

  // ── Gengar ──
  confuseRay: {
    // If more than 1 damage is dealt, the attacker takes 1 of those points instead
    modifyFinal: (c) => {
      if (c.finalDamage > 1) {
        c.finalDamage -= 1;
        c.reflected = 1;
      }
    },
    after: (c) => { if (c.reflected) c.recoil(c.A, c.reflected); }
  },
  curse: {
    // The target's passive ability is switched off for their whole next turn
    after: (c) => {
      if (lastWas(c.D.fx.lastDefense, 'curse')) return;   // "cannot be used twice in a row"
      c.A.fx.nextTurn.passiveOff = true;
      c.log(`${c.A.name}'s passive ability is switched off for their next turn.`);
    }
  },
  nastyPlot: {
    after: (c) => c.give(c.Dp, T.ATTACK_BOOST, 2)
  },
  perishSong: {
    // 1st use arms it. The next use makes both players lose 4 AP, then it starts over.
    after: (c) => {
      if (c.D.fx.perishArmed) {
        c.D.fx.perishArmed = false;
        c.A.ap = Math.max(0, c.A.ap - 4);
        c.D.ap = Math.max(0, c.D.ap - 4);
        c.log('Perish Song: both players lose 4 AP.');
      } else {
        c.D.fx.perishArmed = true;
      }
    }
  },
  taunt: {
    // Gengar's Taunt. Reading: the target cannot use a defense move the next time they are attacked.
    after: (c) => { c.A.fx.cannotDefend = true; }
  },
  toxicSpikes: {
    // Used again in succession: +1 block each time, up to +3
    before: (c) => {
      const streak = lastWas(c.D.fx.lastDefense, 'toxicSpikes') ? Math.min(3, c.D.fx.counters.toxicSpikes + 1) : 0;
      c.D.fx.counters.toxicSpikes = streak;
      c.blockBonus += streak;
    }
  },

  // ── Pikachu ──
  charge: {
    after: (c) => {
      if (lastWas(c.D.fx.lastDefense, 'charge')) {
        const gained = raiseStat(c.Dp, StatTypes.SPECIAL_DEFENSE, 2);
        if (gained) c.log(`${c.D.name}'s Sp Def rose by ${gained}.`);
      }
    }
  },
  charm: {
    after: (c) => { c.give(c.Ap, T.ATTACK_DRAIN); c.give(c.Ap, T.DEFENSE_DRAIN); }
  },
  electricTerrain: {
    // Paralyzes yourself. While paralyzed it costs 5 AP and ignores the Paralysis surcharge (see defenseCostParts)
    after: (c) => c.inflict(c.D, c.D, S.PARALYSIS)
  },
  lightScreen: {
    before: (c) => { c.ignoreAttackerStat = true; }
  },
  thunderWave: {
    // The attacker must use this same attack move next time they attack
    after: (c) => { c.A.fx.nextTurn.forcedMove = c.attackCard.id; }
  },
  wildCharge: {
    before: (c) => { if (lastWas(c.D.fx.lastDefense, 'wildCharge')) c.blockBonus -= 1; }
  },

  // ── Umbreon ──
  calmMind: {
    after: (c) => c.give(c.Dp, T.ATTACK_BOOST, 2)
  },
  hypnosis: {
    after: (c) => c.inflict(c.D, c.A, S.SLEEP)
  },
  moonlight: {
    after: (c) => {
      if (c.attackApCost > 5) {
        const healed = c.Dp.heal(2);
        if (healed) c.log(`${c.D.name} healed ${healed} HP.`);
      }
    }
  },
  spite: {
    after: (c) => { c.A.fx.spite = 2; }
  },
  umbreonTaunt: {
    // "During your next upkeep phase, ignore any status effects on you"
    after: (c) => { c.D.fx.nextTurn.ignoreStatuses = true; }
  },
  torment: {
    after: (c) => {
      if (lastWas(c.D.fx.lastDefense, 'torment')) return;   // "Cannot use twice in a row"
      if (c.Dp.stats[StatTypes.SPECIAL_DEFENSE] >= 3) {
        const healed = c.Dp.heal(2);
        if (healed) c.log(`${c.D.name} healed ${healed} HP.`);
      }
    }
  },

  // ── General ──
  copyCat: {
    // Copy Cat plays the copied card: its block and effects are used (CombatEngine passes that card in)
  },
  defenseCurl: {
    after: (c) => c.give(c.Dp, T.DEFENSE_BOOST, 2)
  },
  doubleTeam: {
    after: (c) => c.give(c.Ap, T.AP_DRAIN)
  },
  growl: {
    after: (c) => c.give(c.Ap, T.ATTACK_DRAIN)
  },
  leer: {
    after: (c) => c.give(c.Ap, T.DEFENSE_DRAIN)
  },
  refresh: {
    // Cures 1 status effect: the one chosen with option `cure` (default: the first one)
    after: (c) => {
      if (lastWas(c.D.fx.lastDefense, 'refresh')) return;   // "Cannot use this ability two turns in a row"
      const mine = statusList(c.Dp);
      if (mine.length === 0) return;
      const chosen = mine.includes(c.opt.cure) ? c.opt.cure : mine[0];
      c.Dp.removeStatusEffect(chosen);
      c.log(`${c.D.name} was cured of ${statusName(chosen)}.`);
    }
  },
  scaryFace: {
    after: (c) => c.give(c.Ap, T.EP_DRAIN)
  }
};

const attackEffect = (card) => (card && ATTACK[card.id]) || null;
const defenseEffect = (card) => (card && DEFENSE[card.id]) || null;

// ───────────────────────────── AP costs ─────────────────────────────

/**
 * What an attack move really costs `player` to use right now.
 * AP cost - Choice Scarf / Agility discount - card discount (Throat Chop) + Paralysis + Lagging Tail + Spite.
 */
function attackCostParts(player, card) {
  const base = card.apCost || 0;
  const cardDelta = attackEffect(card)?.cost ? attackEffect(card).cost({ player, card }) : 0;
  const discount = (player.attackApDiscount || 0) - cardDelta;   // total AP knocked off (cardDelta is 0 or negative)
  const paralysed = player.pokemon.hasStatusEffect(S.PARALYSIS);
  const held = player.heldItem?.card.id === 'laggingTail' ? 1 : 0;
  const spite = player.fx.spite || 0;
  const cost = Math.max(0, base - discount) + (paralysed ? 1 : 0) + held + spite;
  return { base, cost, delta: cost - base, paralysed, discount, held, spite };
}

/**
 * What a defense move really costs `player` right now. `card` is the card actually played (for
 * Copy Cat, the copied card, with copied = true).
 *   Blast Burn: 4 AP instead with a type advantage over the attacker
 *   Electric Terrain: 5 AP while paralyzed, and it ignores the Paralysis surcharge
 *   Repeat Ball: 2 less if the card's type matches the previously used move
 *   + Paralysis + Spite
 */
function defenseCostParts(player, card, { attackerPokemon = null, copied = false } = {}) {
  let base = card.apCost || 0;
  let paralysis = player.pokemon.hasStatusEffect(S.PARALYSIS) ? 1 : 0;
  if (card.id === 'blastBurn' && attackerPokemon && getTypingModifier(card.element, attackerPokemon.type) > 0) {
    base = 4;
  }
  if (card.id === 'electricTerrain' && paralysis) {
    base = 5;
    paralysis = 0;
  }
  const copyExtra = copied ? Rules.COPY_CAT_EXTRA_AP : 0;
  const repeat = player.fx.repeatBall && player.fx.lastMove && player.fx.lastMove.element === card.element ? 2 : 0;
  const spite = player.fx.spite || 0;
  const cost = Math.max(0, base + copyExtra - repeat) + paralysis + spite;
  return { base: card.apCost || 0, cost, delta: cost - (card.apCost || 0), paralysed: paralysis > 0, discount: repeat, held: 0, spite };
}

/**
 * Which card does the defender really play? Copy Cat plays the defense card the attacker used last
 * (card = null if there is none to copy yet).
 */
function resolveUsedDefense(defenseCard, attackerPokemon) {
  if (defenseCard.effects && defenseCard.effects.copyLastDefense) {
    return { card: attackerPokemon.lastDefenseCard || null, copied: true };
  }
  return { card: defenseCard, copied: false };
}

module.exports = {
  newFx,
  resolveUsedDefense,
  ATTACK,
  DEFENSE,
  attackEffect,
  defenseEffect,
  attackCostParts,
  defenseCostParts,
  inflictStatus,
  raiseStat,
  statusList,
  statusName
};
