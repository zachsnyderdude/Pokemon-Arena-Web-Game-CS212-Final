/**
 * Game-state serializer for the LLM opponent.
 *
 * snapshotForLlm(game, actor) -> a compact, plain JSON object: the board as `actor` may see it
 * (the other player's hand is hidden: only its size), the cards involved with their printed text,
 * the last few play-by-play lines, and `legalActions`: exactly what game.getValidActions(actor)
 * allows, each with a short note (cost / damage) worked out by the engine.
 *
 * No UI state goes in. The engine stays the only rule authority: the model picks from the list.
 */

const { Phases } = require('./Constants');

// Never offered to the model (legal, but never a sensible choice for it): keeps the list short
const SKIPPED = new Set(['DISCARD_MAT', 'DISCARD_HELD', 'MOVE_MAT', 'REORDER_HAND']);

const lower = (s) => String(s).toLowerCase();
const ids = (cards) => cards.map(c => c.id);
const mapObject = (map) => Object.fromEntries([...map.entries()]);

function cardEntry(card) {
  const entry = {
    name: card.name,
    type: card.isItem() ? 'item' : card.isAttackMove() ? 'attack' : 'defense',
    effect: card.description || ''
  };
  if (!card.isItem()) {
    entry.element = lower(card.element);
    entry.special = card.isSpecial();
    entry.apCost = card.apCost;
    if (card.isAttackMove()) entry.damage = card.baseDamage;
    else entry.block = card.baseBlock;
  } else {
    entry.epCost = card.epCost;
    if (card.held) entry.held = true;
  }
  return entry;
}

function sideSnapshot(player, { hideHand }) {
  const pk = player.pokemon;
  return {
    pokemon: pk.name,
    type: lower(pk.type),
    hp: pk.hp,
    maxHp: pk.maxHp,
    startingHp: pk.startingHp,
    level: pk.level,
    ep: player.ep,
    ap: player.ap,
    unspentStatPoints: pk.statPoints,
    stats: { ...pk.stats },
    statusEffects: [...pk.statusEffects.keys()],
    tokens: mapObject(pk.tokens),
    hand: hideHand ? `${player.hand.length} cards (hidden)` : ids(player.hand),
    mat: { attack: ids(player.mat.attackMoves), defense: ids(player.mat.defenseMoves) },
    heldItem: player.heldItem
      ? { card: player.heldItem.card.id, upkeepsLeft: player.heldItem.remaining }
      : null,
    deckCount: player.deck.count,
    discard: ids(player.discardPile)
  };
}

/** One short human-readable line about what an action costs / does, from the engine's own numbers. */
function noteFor(game, action, actor) {
  const p = game.player(actor);
  const card = [...p.hand, ...p.mat.attackMoves, ...p.mat.defenseMoves].find(c => c.id === action.moveId);
  if (!card) return undefined;
  try {
    const info = game.cardInfo(card.id, actor);
    if (action.actionType === 'ATTACK') return `${card.name}: ${info.cost.cost} AP, about ${info.total} damage (before the enemy's block / type)`;
    if (action.actionType === 'DEFEND') return `${card.name}: ${info.cost.cost} AP, blocks about ${info.total}`;
    if (action.actionType === 'PLACE_MOVE') return `${card.name}: costs 2 EP, gives 1 AP`;
    if (action.actionType === 'USE_ITEM') return `${card.name}: costs ${card.epCost} EP`;
    if (action.actionType === 'SELL_CARD') return `${card.name}: gives 1 EP and 1 AP`;
  } catch {
    /* a note is optional */
  }
  return undefined;
}

/** The list of moves the model may choose from, straight from the engine. */
function legalActionsFor(game, actor) {
  const phase = game.state.phase;
  return game.getValidActions(actor)
    .filter(a => !SKIPPED.has(a.actionType))
    // discarding from hand is only a sensible choice when the turn cannot end otherwise
    .filter(a => a.actionType !== 'DISCARD_CARD' || phase === Phases.TURN_END)
    .map(a => {
      const out = { actionType: a.actionType };
      if (a.moveId !== undefined) out.moveId = a.moveId;
      if (a.target !== undefined) out.target = a.target;
      if (a.options !== undefined) out.options = a.options;
      const note = noteFor(game, a, actor);
      if (note) out.note = note;
      return out;
    });
}

/**
 * @param {Game} game
 * @param {number} actor  which player the model controls (1 = the opponent)
 * @param {object} [opts]
 * @param {number} [opts.logLines=3]  how many recent play-by-play lines to include
 */
function snapshotForLlm(game, actor = 1, { logLines = 3 } = {}) {
  const s = game.state;
  const me = game.player(actor);
  const enemy = game.player(actor === 0 ? 1 : 0);

  const snapshot = {
    youAre: 'opponent',
    turn: s.turnNumber,
    phase: s.phase,
    yourTurn: s.activePlayerIndex === actor,
    you: sideSnapshot(me, { hideHand: false }),
    enemy: sideSnapshot(enemy, { hideHand: true })
  };

  if (s.pendingAttack) {
    const attacker = game.player(s.pendingAttack.attackerIndex);
    const attackInfo = game.cardInfo(s.pendingAttack.attackCard, s.pendingAttack.attackerIndex);
    snapshot.pendingAttack = {
      attackedBy: s.pendingAttack.attackerIndex === actor ? 'you' : 'enemy',
      attacker: attacker.pokemon.name,
      card: s.pendingAttack.attackCard.id,
      about: `${attackInfo.total} damage before block`,
      forcedDefense: (s.pendingAttack.options && s.pendingAttack.options.forceDefense) || null
    };
  }
  if (s.pendingSync && s.pendingSync.length > 0) {
    snapshot.pendingSynchronize = { status: s.pendingSync[0].status, cost: '3 EP to avoid it' };
  }

  // the printed text of every card the model can see mentioned above
  const everything = [
    ...me.hand, ...me.mat.attackMoves, ...me.mat.defenseMoves,
    ...enemy.mat.attackMoves, ...enemy.mat.defenseMoves,
    ...(me.heldItem ? [me.heldItem.card] : []), ...(enemy.heldItem ? [enemy.heldItem.card] : []),
    ...(s.pendingAttack ? [s.pendingAttack.attackCard] : [])
  ];
  snapshot.cards = {};
  for (const c of everything) snapshot.cards[c.id] = cardEntry(c);

  snapshot.recentLog = (s.eventLog || []).slice(-logLines);
  snapshot.legalActions = legalActionsFor(game, actor);
  return snapshot;
}

module.exports = { snapshotForLlm, legalActionsFor };
