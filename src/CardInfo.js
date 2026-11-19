/**
 * Card output calculator (rules live here, not in the UI).
 *
 * describeCard(card, player) works out what a card does for the player who owns it right now:
 *   • damage / block: base value plus each modifier, as separate parts, so the UI can show
 *     "3 + 2 + 2 = 7" or "3 - 1 = 2"
 *   • notes: status effects that change how the move plays (Burn, Frozen, Sleep ...)
 *   • cost: the AP (moves) or EP (items) it really costs, so the UI can colour it
 *
 * Parts mirror CombatEngine.executeAttack:
 *   stat   - threshold bonus of the matching stat (Burn removes the attacker's stat bonuses)
 *   blaze  - Charizard at or below 1/4 of starting HP, Fire attacks
 *   token  - Attack / Defense Boost (+1, off while Frozen) and Drain (-1)
 *   item   - Held item (Lagging Tail: +1 damage)
 * The opponent's matching stat, typing and defense card are subtracted when the attack resolves.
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
const { attackCostParts, defenseCostParts } = require('./CardEffects');

const STAT_BY_SUBTYPE = {
  [MoveSubTypes.ATTACK]: StatTypes.ATTACK,
  [MoveSubTypes.SPECIAL_ATTACK]: StatTypes.SPECIAL_ATTACK,
  [MoveSubTypes.DEFENSE]: StatTypes.DEFENSE,
  [MoveSubTypes.SPECIAL_DEFENSE]: StatTypes.SPECIAL_DEFENSE
};

const EMPTY = Object.freeze({
  kind: null, base: 0, parts: [], total: 0, notes: [], statKey: null, statValue: 0, burned: false, hasMods: false,
  cost: { base: 0, cost: 0, delta: 0, paralysed: false, discount: 0, held: 0 }
});

/**
 * What a card really costs `player` right now. `opponent` (optional) lets Blast Burn know the type it
 * would be defending against. The calculation itself is in CardEffects (shared with combat).
 */
function describeCost(card, player, opponent = null) {
  if (card.isItem()) {
    const base = card.epCost || 0;
    return { base, cost: base, delta: 0, paralysed: false, discount: 0, held: 0, spite: 0 };
  }
  if (card.isAttackMove()) return attackCostParts(player, card);
  return defenseCostParts(player, card, { attackerPokemon: opponent ? opponent.pokemon : null });
}

function describeCard(card, player, opponent = null) {
  if (!card) return EMPTY;
  const pokemon = player.pokemon;
  const cost = describeCost(card, player, opponent);

  const isAttack = card.isAttackMove();
  const isDefense = card.isDefenseMove();
  if (!isAttack && !isDefense) return { ...EMPTY, cost };

  const kind = isAttack ? 'damage' : 'block';
  const base = isAttack ? card.baseDamage : card.baseBlock;
  const statKey = STAT_BY_SUBTYPE[card.subType];
  let statValue = pokemon.stats[statKey] || 0;
  const parts = [];
  const notes = [];

  // Cards that print no damage / block (status moves, Copy Cat) get no modifiers.
  if (!(base > 0)) {
    return { kind, base, parts, total: base, notes, statKey, statValue, burned: false, hasMods: false, cost };
  }

  // --- stats ---
  if (isAttack && card.subType === MoveSubTypes.SPECIAL_ATTACK &&
      pokemon.name === PokemonNames.PIKACHU && pokemon.lightningRodActive) {
    statValue = Math.min(Rules.MAX_STAT_VALUE, statValue + 4);
    notes.push('Lightning Rod: +4 Special Attack for this attack.');
  }
  const special = isAttack && card.subType === MoveSubTypes.SPECIAL_ATTACK;
  if (special && player.fx && player.fx.spAtkBoost) {
    statValue = Math.min(Rules.MAX_STAT_VALUE, statValue + player.fx.spAtkBoost);
    notes.push(`Charge Beam: +${player.fx.spAtkBoost} Special Attack for this attack.`);
  }
  const burned = isAttack && pokemon.hasStatusEffect(StatusEffects.BURN);
  if (burned) notes.push('Burn: you cannot use bonuses from Stats.');
  const snarled = special && player.fx && player.fx.thisTurn.noSpAtkBonus;
  if (snarled) notes.push('Snarl: your Special Attack bonus does not apply this turn.');
  const stat = burned || snarled ? 0 : StatCalculator.getThresholdBonus(statValue);
  if (stat) parts.push({ key: 'stat', value: stat, label: 'stat' });

  // --- Blaze (Fire attacks only) ---
  if (isAttack && card.element === Elements.FIRE && pokemon.isBlazeActive()) {
    parts.push({ key: 'blaze', value: 2, label: 'Blaze' });
  }

  // --- Held item ---
  if (isAttack && player.heldItem?.card.id === 'laggingTail') {
    parts.push({ key: 'item', value: 1, label: 'Lagging Tail' });
  }

  // --- tokens (next attack / next defense) ---
  const boost = isAttack ? Tokens.ATTACK_BOOST : Tokens.DEFENSE_BOOST;
  const drain = isAttack ? Tokens.ATTACK_DRAIN : Tokens.DEFENSE_DRAIN;
  const word = isAttack ? 'Attack' : 'Defense';
  if (pokemon.hasToken(boost)) {
    if (pokemon.hasStatusEffect(StatusEffects.FROZEN)) notes.push(`Frozen: your ${word} Boost token has no effect.`);
    else parts.push({ key: 'token', value: 1, label: `${word} Boost token` });
  }
  if (pokemon.hasToken(drain)) parts.push({ key: 'token', value: -1, label: `${word} Drain token` });

  // --- other statuses that change how this move plays ---
  if (isAttack && pokemon.hasStatusEffect(StatusEffects.SLEEP)) {
    notes.push('Sleep: this attack cannot benefit from typing advantages.');
  }
  if (pokemon.hasStatusEffect(StatusEffects.PARALYSIS)) {
    notes.push(`Paralysis: this ${isAttack ? 'attack' : 'defense'} costs 1 extra AP.`);
  }
  if (pokemon.hasStatusEffect(StatusEffects.CONFUSION)) {
    notes.push('Confusion: you cannot use the same move twice in a row.');
  }

  const total = Math.max(0, base + parts.reduce((n, p) => n + p.value, 0));
  return { kind, base, parts, total, notes, statKey, statValue, burned, hasMods: parts.length > 0, cost };
}

module.exports = { describeCard, describeCost };
