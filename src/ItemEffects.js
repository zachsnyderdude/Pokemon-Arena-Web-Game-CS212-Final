/**
 * Item card effects.
 *
 * `planItem(card, player)` answers "can this item be used right now, and what does it do?":
 *   { ok: true,  lines: [...], apply(player), held?: true, duration?: number|null, drawsCards?: boolean }
 *   { ok: false, reason: '...' }
 *
 * `lines` is human readable text for confirmation pop-ups. `apply(player)` mutates the player
 * (Player.useItem pays the EP cost and moves the card first; Held items are put in the Held Item
 * slot instead of the discard pile).
 *
 * Every item card is implemented:
 *   - heals, gaining AP / EP, curing status effects, level-ups, Rare Candy, drawing, Choice Scarf,
 *     Air Balloon, Repeat Ball
 *   - items that pick a card (HM, TM, Great Ball, Poke Ball): the player's pick arrives in options.pick
 *   - Held items (Leftovers, Lagging Tail, Safety Goggles, Shell Bell, Focus Sash, Binding Band,
 *     Rocky Helmet): their effects are applied by the upkeep / combat code while they are held
 *   - Scope Lens and Escape Rope are used while attacking / defending (Options.js asks at that moment)
 */

const { Rules, StatusEffects } = require('./Constants');

const STATUS_LABEL = {
  [StatusEffects.BLEED]: 'Bleed',
  [StatusEffects.BURN]: 'Burn',
  [StatusEffects.PARALYSIS]: 'Paralysis',
  [StatusEffects.FROZEN]: 'Frozen',
  [StatusEffects.POISON]: 'Poison',
  [StatusEffects.CONFUSION]: 'Confusion',
  [StatusEffects.SLEEP]: 'Sleep'
};
const ALL_STATUSES = Object.values(StatusEffects);

const GAINS = {
  elixer: { ap: 5 },
  ether: { ap: 3 },
  luxuryBall: { ep: 2, ap: 2 }
};
const HEALS = { potion: 3, superPotion: 5, hyperPotion: 8 };
const CURES = {
  awakenedAntidote: [StatusEffects.POISON, StatusEffects.SLEEP],
  bleedingParalyzeHeal: [StatusEffects.BLEED, StatusEffects.PARALYSIS],
  icyBurnHeal: [StatusEffects.BURN, StatusEffects.FROZEN],
  fullHeal: ALL_STATUSES,
  unconfused: [StatusEffects.CONFUSION]
};

// Held items: how many of the owner's upkeeps they last (null = until discarded / used up)
const HELD_DURATION = { leftOvers: 3 };
const HELD_NOTES = {
  leftOvers: 'Gain 1 HP in each of your next 3 upkeep phases, then it is discarded.',
  laggingTail: 'Your attack moves cost 1 more AP and deal +1 extra damage.',
  safetyGoggles: 'You are immune to Poison and Burn.',
  shellBell: 'After dealing 3 or more damage with a move, heal 1 HP.',
  focusSash: 'If you would be reduced to 0 HP, survive with 1 HP instead (then it is discarded).',
  bindingBand: 'Bleed and Poison you apply deal 1 extra damage when they take effect.',
  rockyHelmet: 'When you defend you may pay 1 AP to deal 1 damage to the attacking Pokémon.'
};

// Used while attacking / defending: the game asks when that moment comes
const COMBAT_ITEMS = {
  escapeRope: 'Escape Rope is used while defending: you will be asked when an attack comes.',
  scopeLens: 'Scope Lens is used while attacking: you will be asked when you attack with a type advantage.'
};

const label = (s) => STATUS_LABEL[s] || s;
const list = (ids) => ids.map(label).join(' and ');
const activeStatuses = (pokemon, ids) => ids.filter(s => pokemon.hasStatusEffect(s));
const canGainHp = (pokemon) => !pokemon.hasStatusEffect(StatusEffects.POISON);

function planItem(card, player, options = {}) {
  const id = card.id;
  const pokemon = player.pokemon;
  const fail = (reason) => ({ ok: false, reason });

  // --- Held items sit in the Held Item slot ---
  if (card.held) {
    if (player.heldItem) return fail('Your Held Item slot is already in use. Discard that item first.');
    return {
      ok: true,
      held: true,
      duration: HELD_DURATION[id] ?? null,
      lines: [`Equip ${card.name} in your Held Item slot. ${HELD_NOTES[id] || card.description}`],
      apply: () => {}
    };
  }

  // --- gain AP / EP ---
  if (GAINS[id]) {
    const g = GAINS[id];
    const parts = [];
    if (g.ep) parts.push(`${g.ep} EP (EP ${player.ep} → ${player.ep + g.ep})`);
    if (g.ap) parts.push(`${g.ap} AP (AP ${player.ap} → ${player.ap + g.ap})`);
    return {
      ok: true,
      lines: [`Gain ${parts.join(' and ')}.`],
      apply: (pl) => { pl.ep += g.ep || 0; pl.ap += g.ap || 0; }
    };
  }
  if (id === 'friendBall') {
    const moves = player.mat.attackMoves.length + player.mat.defenseMoves.length;
    if (moves === 0) return fail('Friend Ball gives 1 AP per active move, and you have no moves on your mat.');
    return {
      ok: true,
      lines: [`Gain ${moves} AP, 1 for each active move on your mat (AP ${player.ap} → ${player.ap + moves}).`],
      apply: (pl) => { pl.ap += moves; }
    };
  }

  // --- heal ---
  if (HEALS[id]) {
    const n = HEALS[id];
    if (!canGainHp(pokemon)) return fail('Poison: you cannot gain HP.');
    if (pokemon.hp >= pokemon.maxHp) return fail(`HP is already at the maximum (${pokemon.maxHp}).`);
    return {
      ok: true,
      lines: [`Heal ${n} HP (HP ${pokemon.hp} → ${Math.min(pokemon.maxHp, pokemon.hp + n)}).`],
      apply: (pl) => { pl.pokemon.heal(n); }
    };
  }

  // --- cure status effects ---
  if (CURES[id]) {
    const present = activeStatuses(pokemon, CURES[id]);
    if (!present.length) {
      return fail(id === 'fullHeal' ? 'You have no status effects to remove.' : `You have no ${list(CURES[id])} to remove.`);
    }
    return {
      ok: true,
      lines: [`Remove ${list(present)}.`],
      apply: (pl) => { present.forEach(s => pl.pokemon.removeStatusEffect(s)); }
    };
  }
  if (id === 'healBall') {
    const present = activeStatuses(pokemon, ALL_STATUSES);
    if (!present.length && pokemon.hp >= pokemon.maxHp) return fail('You have no status effect to remove and HP is full.');
    const removed = present[0] || null;
    return {
      ok: true,
      lines: [
        removed
          ? `Remove ${label(removed)}${present.length > 1 ? ' (the first of your status effects)' : ''}.`
          : 'No status effect to remove.',
        'Heal 2 HP.'
      ],
      apply: (pl) => {
        if (removed) pl.pokemon.removeStatusEffect(removed);
        pl.pokemon.heal(2);
      }
    };
  }

  // --- levelling ---
  if (id === 'masterBall') {
    if (pokemon.level >= Rules.MAX_LEVEL) return fail('Already at the maximum level (8).');
    const next = pokemon.level + 1;
    const pts = next <= 4 ? 2 : 1;
    return {
      ok: true,
      lines: [`Instantly level up to Level ${next}: +${pts} Stat Point${pts > 1 ? 's' : ''} and heal ${Rules.LEVEL_UP_HEAL_HP} HP.`],
      apply: (pl) => { pl.pokemon.levelUpBanked(); }
    };
  }
  if (id === 'rareCandy') {
    if (pokemon.level >= Rules.MAX_LEVEL) return fail('Already at the maximum level (8).');
    if (player.levelDiscount) return fail('Your next level up is already reduced by a Rare Candy.');
    return {
      ok: true,
      lines: [`Your next Level Up costs only ${Rules.RARE_CANDY_EP_COST} EP and ${Rules.RARE_CANDY_AP_COST} AP.`],
      apply: (pl) => { pl.levelDiscount = true; }
    };
  }

  // --- one-turn / one-use effects ---
  if (id === 'airBalloon') {
    if (player.fx.airBalloon) return fail('Air Balloon is already active this turn.');
    return {
      ok: true,
      lines: ['The attack move you use this turn has the type advantage.'],
      apply: (pl) => { pl.fx.airBalloon = true; }
    };
  }
  if (id === 'repeatBall') {
    if (player.fx.repeatBall) return fail('Repeat Ball is already active.');
    return {
      ok: true,
      lines: ['Your next defense move costs 2 less AP if it is the same type as your previously used move.'],
      apply: (pl) => { pl.fx.repeatBall = true; }
    };
  }

  // --- pick a card ---
  if (id === 'hm' || id === 'tm') {
    const attack = id === 'hm';
    const matches = player.deck.cards.filter(c => (attack ? c.isAttackMove() : c.isDefenseMove()));
    if (matches.length === 0) return fail(`There is no ${attack ? 'attack' : 'defense'} move left in your deck.`);
    const chosen = matches.find(c => c.id === options.pick);
    if (!chosen) return fail('Choose which card to search for.');
    return {
      ok: true,
      revealsDeck: true,
      lines: [`Search your deck: ${chosen.name} goes into your hand, then your deck is shuffled.`],
      apply: (pl) => { pl.searchDeck(chosen.id); }
    };
  }
  if (id === 'greatBall') {
    const top = player.peekDeck(5);
    if (top.length === 0) return fail('Your deck is empty.');
    const index = Number(options.pick);
    if (!Number.isInteger(index) || index < 0 || index >= top.length) return fail('Choose which card to keep.');
    return {
      ok: true,
      revealsDeck: true,
      lines: [`Refine ${top.length}: keep ${top[index].name}. The other cards go to the bottom of your deck.`],
      apply: (pl) => { pl.refineFree(index, 5); }
    };
  }
  if (id === 'pokeBall') {
    const mat = [...player.mat.attackMoves, ...player.mat.defenseMoves];
    if (mat.length === 0) return fail('You have no active move on your mat to return.');
    const chosen = mat.find(c => c.id === options.pick);
    if (!chosen) return fail('Choose which active move to return to your hand.');
    return {
      ok: true,
      drawsCards: true,
      lines: [`Return ${chosen.name} from your mat to your hand and draw 1 card.`],
      apply: (pl) => { pl.returnMatCardToHand(chosen.id); pl.drawCard(); }
    };
  }

  // --- draw ---
  if (id === 'ultraBall') {
    const n = Math.min(3, player.deck.count + player.discardPile.length);
    if (n === 0) return fail('Your deck is empty.');
    return {
      ok: true,
      drawsCards: true,
      lines: [`Draw ${n} card${n > 1 ? 's' : ''}.`],
      apply: (pl) => { for (let i = 0; i < 3; i++) pl.drawCard(); }
    };
  }

  // --- cost change ---
  if (id === 'choiceScarf') {
    if (player.attackApDiscount > 0) return fail('Your next attack is already cheaper.');
    return {
      ok: true,
      lines: ['Your next attack costs 2 less AP.'],
      apply: (pl) => { pl.attackApDiscount = 2; }
    };
  }

  if (COMBAT_ITEMS[id]) return fail(COMBAT_ITEMS[id]);
  return fail(`${card.name} isn't implemented yet.`);
}

module.exports = { planItem, HELD_DURATION };
