/**
 * Game session: the one object the UI (and the opponent AI) talks to.
 *
 * Everything a player can do is an ACTION, a small JSON object:
 *
 *   { actionType: 'PLACE_MOVE', moveId: 'ember', target: 'attack' }
 *
 *   actionType   what to do (see ACTIONS below)
 *   moveId       the id of the card involved (hand / mat card), when there is one
 *   target       an optional extra: a zone, a stat name, a slot index, or 'opponent' for attacks
 *   options      optional answers to the card's own choices, e.g. { rockyHelmet: true } (see Options.js)
 *
 * The same actions are used for the human player and the opponent AI. All rule checks
 * (phases, costs, limits, whose turn it is) happen in the engine; an illegal action throws
 * an Error whose message explains why.
 *
 *   game.dispatch(action, actor)       run an action for player `actor` (0 = you, 1 = opponent)
 *   game.getValidActions(actor)        every action `actor` could legally take right now
 *   game.preview(action, actor)        what an action would cost / do, without doing it
 *   game.questions(action, actor)      the optional choices an action offers (Rocky Helmet, Ember, pick a card ...)
 *   game.decisionMaker()               who has to act next (0, 1, or null while setting up / game over)
 *   game.undo()                        take back the player's last small action
 *   game.cardInfo(card, actor)         damage / block breakdown and real cost of a card
 */

const {
  Rules,
  Phases,
  StatTypes,
  PokemonNames,
  Elements
} = require('./Constants');
const Pokemon = require('./Pokemon');
const Player = require('./Player');
const Deck = require('./Deck');
const GameState = require('./GameState');
const { planItem } = require('./ItemEffects');
const { describeCard } = require('./CardInfo');
const { resolveUsedDefense, defenseCostParts } = require('./CardEffects');
const Options = require('./Options');
const { deepClone } = require('./clone');

const ACTIONS = Object.freeze({
  // before turn 1
  SETUP_PLACE: 'SETUP_PLACE',     // moveId: free placement of 1 attack and 1 defense move
  SETUP_DONE: 'SETUP_DONE',
  // Main Phase
  PLACE_MOVE: 'PLACE_MOVE',       // moveId, target: 'attack' | 'defense' (or a slot index)
  MOVE_MAT: 'MOVE_MAT',           // moveId, target: new index in its row
  DISCARD_MAT: 'DISCARD_MAT',     // moveId
  DISCARD_CARD: 'DISCARD_CARD',   // moveId (hand card; Main Phase or end of turn)
  DISCARD_HELD: 'DISCARD_HELD',
  SELL_CARD: 'SELL_CARD',         // moveId (hand card): +1 EP and +1 AP
  USE_ITEM: 'USE_ITEM',           // moveId
  LEVEL_UP: 'LEVEL_UP',
  ALLOCATE_STAT: 'ALLOCATE_STAT', // target: stat name
  DRAW_EXTRA: 'DRAW_EXTRA',
  REFINE: 'REFINE',               // options.pick: which of the top 3 cards to keep (costs 5 EP)
  END_MAIN: 'END_MAIN',
  // Attacking Phase
  ATTACK: 'ATTACK',               // moveId, target: 'opponent'
  SKIP_ATTACK: 'SKIP_ATTACK',
  // Defensive Phase (the player being attacked)
  DEFEND: 'DEFEND',               // moveId
  NO_DEFENSE: 'NO_DEFENSE',
  // End of turn
  // Umbreon's Synchronize: the player who inflicted a status effect on Umbreon answers
  SYNC_PAY: 'SYNC_PAY',           // pay 3 EP to avoid getting the status effect too
  SYNC_DECLINE: 'SYNC_DECLINE',   // take the status effect
  END_TURN: 'END_TURN',           // discardIds: [] optional cards to discard down to 5
  // Always allowed (not a game move): arrange the hand
  REORDER_HAND: 'REORDER_HAND'    // moveId: the card, target: the card id it should go in front of
});

// Actions that change nothing about the game itself: they neither become undoable nor close the undo window
const NEUTRAL = new Set([ACTIONS.REORDER_HAND]);

// Small actions the player may take back with Undo
const UNDOABLE = new Set([
  ACTIONS.PLACE_MOVE, ACTIONS.MOVE_MAT, ACTIONS.DISCARD_MAT, ACTIONS.DISCARD_CARD,
  ACTIONS.DISCARD_HELD, ACTIONS.SELL_CARD, ACTIONS.USE_ITEM, ACTIONS.LEVEL_UP, ACTIONS.ALLOCATE_STAT
]);

const POKEMON = {
  charizard: { name: PokemonNames.CHARIZARD, type: Elements.FIRE },
  gengar: { name: PokemonNames.GENGAR, type: Elements.GHOST },
  pikachu: { name: PokemonNames.PIKACHU, type: Elements.ELECTRIC },
  umbreon: { name: PokemonNames.UMBREON, type: Elements.DARK }
};

const STAT_NAMES = Object.values(StatTypes);

const playerOf = (state, index) => (index === 0 ? state.player1 : state.player2);

/** Who has to act next: the defender while an attack is pending, otherwise the active player. */
function decisionMakerOf(state) {
  if (state.winner || state.phase === Phases.GAME_OVER || state.phase === Phases.SETUP) return null;
  if (state.pendingSync.length > 0) return state.pendingSync[0].playerId === state.player1.id ? 0 : 1;
  if (state.phase === Phases.DEFENSE) return state.activePlayerIndex === 0 ? 1 : 0;
  return state.activePlayerIndex;
}

/**
 * Run one action on `state` (mutates it). Throws an Error if the action is illegal.
 * Returns { label, clearsUndo }.
 */
function applyAction(state, action, actor) {
  const type = action && action.actionType;
  if (!ACTIONS[type]) throw new Error(`Unknown action "${type}"`);
  if (state.winner || state.phase === Phases.GAME_OVER) throw new Error('The game is over.');

  const player = playerOf(state, actor);
  const phase = state.phase;
  if (type === ACTIONS.REORDER_HAND) {
    player.reorderHand(action.moveId, action.target);
    return { label: null, clearsUndo: false };
  }
  const need = (ok, message) => { if (!ok) throw new Error(message); };
  if (state.pendingSync.length > 0 && type !== ACTIONS.SYNC_PAY && type !== ACTIONS.SYNC_DECLINE) {
    throw new Error('Answer the Synchronize question first.');
  }
  const inPhase = (message, ...phases) => need(phases.includes(phase), message);
  const myTurn = () => need(state.activePlayerIndex === actor, 'It is not your turn.');
  const handCard = () => {
    const c = player.hand.find(x => x.id === action.moveId);
    need(c, 'That card is not in your hand.');
    return c;
  };
  const matCard = (row) => {
    const c = player.mat[row].find(x => x.id === action.moveId);
    need(c, 'That card is not on your mat.');
    return c;
  };
  let label = null;
  let clearsUndo = false;

  switch (type) {
    case ACTIONS.SETUP_PLACE: {
      inPhase('Free placement is only allowed during setup.', Phases.SETUP);
      need(!state.setupReady[actor], 'You are already ready.');
      const card = handCard();
      state.setupPlaceMove(player, card);
      state.log(`${player.name} placed ${card.name}.`);
      break;
    }
    case ACTIONS.SETUP_DONE:
      inPhase('Setup is already over.', Phases.SETUP);
      state.markSetupReady(player);
      if (state.phase !== Phases.SETUP) state.log('The battle begins!');
      break;

    case ACTIONS.PLACE_MOVE: {
      inPhase('Moves can only be placed during the Main Phase.', Phases.MAIN);
      myTurn();
      const card = handCard();
      const zone = card.isAttackMove() ? 'attack' : card.isDefenseMove() ? 'defense' : null;
      need(zone, 'Only Attack and Defense moves can be placed on the mat.');
      need(action.target === undefined || action.target === null || typeof action.target === 'number' || action.target === zone,
        zone === 'attack' ? 'Only Attack / Special Attack moves go in attack slots.'
                          : 'Only Defense / Special Defense moves go in defense slots.');
      player.placeMove(card);
      if (typeof action.target === 'number') player.moveMatCard(card.id, action.target);
      state.log(`${player.name} placed ${card.name}.`);
      label = `Placed ${card.name}`;
      break;
    }
    case ACTIONS.MOVE_MAT: {
      inPhase('Mat cards can only be moved during the Main Phase.', Phases.MAIN);
      myTurn();
      const card = player.moveMatCard(action.moveId, Number(action.target) || 0);
      label = `Moved ${card.name}`;
      break;
    }
    case ACTIONS.DISCARD_MAT: {
      inPhase('Mat cards can only be discarded during the Main Phase.', Phases.MAIN);
      myTurn();
      const card = player.discardFromMat(action.moveId);
      state.log(`${player.name} discarded ${card.name} from the mat.`);
      label = `Discarded ${card.name}`;
      break;
    }
    case ACTIONS.DISCARD_CARD: {
      inPhase('Cards can only be discarded during the Main Phase or at the end of your turn.', Phases.MAIN, Phases.TURN_END);
      myTurn();
      const card = player.discardFromHand(action.moveId);
      state.log(`${player.name} discarded a card.`);
      label = `Discarded ${card.name}`;
      break;
    }
    case ACTIONS.DISCARD_HELD: {
      inPhase('Your Held item can only be discarded during the Main Phase.', Phases.MAIN);
      myTurn();
      const card = player.discardHeldItem();
      state.log(`${player.name} discarded ${card.name}.`);
      label = `Discarded ${card.name}`;
      break;
    }
    case ACTIONS.SELL_CARD: {
      inPhase('Cards can only be sold during the Main Phase.', Phases.MAIN);
      myTurn();
      if ([...player.mat.attackMoves, ...player.mat.defenseMoves].some(c => c.id === action.moveId)) {
        player.sellCardFromMat();   // throws: mat cards can only be discarded, never sold
      }
      const card = player.sellCardFromHand(action.moveId);
      state.log(`${player.name} sold a card.`);
      label = `Sold ${card.name}`;
      break;
    }
    case ACTIONS.USE_ITEM: {
      inPhase('Items can be used during your Main Phase.', Phases.MAIN);
      myTurn();
      const card = handCard();
      const options = action.options || {};
      Options.checkOptions(Options.itemQuestions(state, actor, card), options);
      const plan = card.isItem() ? planItem(card, player, options) : null;
      if (plan && (plan.drawsCards || plan.revealsDeck)) clearsUndo = true;   // drawing / searching reveals the deck
      player.useItem(action.moveId, Options.cleanOptions(options));
      state.log(`${player.name} used ${card.name}.`);
      label = `Used ${card.name}`;
      break;
    }
    case ACTIONS.LEVEL_UP: {
      inPhase('You can level up during your Main Phase.', Phases.MAIN);
      myTurn();
      const result = player.levelUpBanked();
      state.log(`${player.name} reached Level ${result.newLevel}.`);
      label = `Level Up to ${result.newLevel}`;
      break;
    }
    case ACTIONS.ALLOCATE_STAT: {
      inPhase('You can spend Stat Points during your Main Phase.', Phases.MAIN);
      myTurn();
      need(STAT_NAMES.includes(action.target), `"${action.target}" is not a stat.`);
      player.pokemon.allocateStatPoint(action.target);
      label = `+1 ${action.target}`;
      break;
    }
    case ACTIONS.DRAW_EXTRA:
      inPhase('You can draw an extra card during your Main Phase.', Phases.MAIN);
      myTurn();
      need(player.deck.count + player.discardPile.length > 0, 'Your deck is empty.');
      player.drawExtraCard();
      state.log(`${player.name} drew an extra card.`);
      clearsUndo = true;   // drawing reveals the deck
      break;
    case ACTIONS.REFINE: {
      inPhase('You can refine during your Main Phase.', Phases.MAIN);
      myTurn();
      const options = action.options || {};
      Options.checkOptions(Options.refineQuestions(state, actor), options);
      need(player.deck.count > 0, 'Your deck is empty.');
      player.refine(Number(options.pick) || 0);
      state.log(`${player.name} refined their deck.`);
      clearsUndo = true;   // looking at the deck reveals it
      break;
    }
    case ACTIONS.END_MAIN:
      inPhase('The Main Phase is already over.', Phases.MAIN);
      myTurn();
      state.enterAttackPhase();
      clearsUndo = true;
      break;

    case ACTIONS.ATTACK: {
      inPhase('You can only attack during the Attacking Phase.', Phases.ATTACK);
      myTurn();
      const card = matCard('attackMoves');
      const options = action.options || {};
      Options.checkOptions(Options.attackQuestions(state, actor, card), options);
      state.declareAttack({ attackCard: card, attackOptions: Options.cleanOptions(options) });
      clearsUndo = true;
      break;
    }
    case ACTIONS.SKIP_ATTACK:
      inPhase('You can only skip your attack during the Attacking Phase.', Phases.ATTACK, Phases.MAIN);
      myTurn();
      state.skipAttack();
      clearsUndo = true;
      break;

    case ACTIONS.DEFEND:
    case ACTIONS.NO_DEFENSE: {
      inPhase('You can only defend during the Defensive Phase.', Phases.DEFENSE);
      need(decisionMakerOf(state) === actor, 'You are not the one being attacked.');
      const defenseCard = type === ACTIONS.DEFEND ? matCard('defenseMoves') : null;
      const options = action.options || {};
      Options.checkOptions(Options.defenseQuestions(state, actor, defenseCard), options);
      state.resolveDefense({ defenseCard, options: Options.cleanOptions(options) });
      clearsUndo = true;
      break;
    }
    case ACTIONS.SYNC_PAY:
    case ACTIONS.SYNC_DECLINE:
      state.resolveSync(player, type === ACTIONS.SYNC_PAY);
      clearsUndo = true;
      break;
    case ACTIONS.END_TURN:
      myTurn();
      state.endTurn(action.discardIds || []);
      if (!state.winner) state.log(`--- ${state.activePlayer.name}'s turn ---`);
      clearsUndo = true;
      break;
    default:
      throw new Error(`Unhandled action "${type}"`);
  }
  return { label, clearsUndo };
}

class Game {
  constructor(state, { rng = Math.random } = {}) {
    this.state = state;
    this.rng = rng;
    this.undoStack = [];      // [{ label, state }] snapshots from before each undoable action
  }

  /**
   * Start a new game in the SETUP phase: decks are built from the card registry and each
   * player draws 5 cards.
   * @param {object} opts
   * @param {object} opts.cardData   parsed public/assets/cards.json
   * @param {string[]} opts.pokemon  two Pokémon ids, e.g. ['charizard', 'gengar'] (you, opponent)
   * @param {string[]} [opts.names]
   * @param {Function} [opts.rng]
   */
  static create({ cardData, pokemon, names = ['You', 'Opponent'], rng = Math.random }) {
    const players = pokemon.map((id, i) => {
      const info = POKEMON[id];
      if (!info) throw new Error(`Unknown Pokémon "${id}"`);
      return new Player({
        id: `p${i + 1}`,
        name: names[i],
        pokemon: new Pokemon({ name: info.name, type: info.type }),
        deck: Deck.fromCardData(cardData, id, rng)
      });
    });
    const state = new GameState({ player1: players[0], player2: players[1] });
    state.startSetup();
    state.log('Setup: place 1 attack move and 1 defense move for free, then press Ready.');
    return new Game(state, { rng });
  }

  get phase() { return this.state.phase; }
  get winner() { return this.state.winner; }
  get eventLog() { return this.state.eventLog; }
  player(index) { return playerOf(this.state, index); }

  decisionMaker() { return decisionMakerOf(this.state); }

  /** Run an action for player `actor`. Throws an Error (with a readable message) if illegal. */
  dispatch(action, actor = 0) {
    // Try it on a throw-away copy first: an illegal action throws here and the live game is untouched
    applyAction(deepClone(this.state), action, actor);

    const before = deepClone(this.state);   // snapshot for Undo
    const result = applyAction(this.state, action, actor);

    // Undo only covers the human player's small actions; anything else closes the undo window
    if (NEUTRAL.has(action.actionType)) {
      // arranging the hand leaves the undo window as it was
    } else if (actor === 0 && result.label && UNDOABLE.has(action.actionType) && !result.clearsUndo) {
      this.undoStack.push({ label: result.label, state: before });
      if (this.undoStack.length > 20) this.undoStack.shift();
    } else {
      this.undoStack = [];
    }
    return { ok: true, label: result.label };
  }

  /** Would this action be legal right now? */
  canDo(action, actor = 0) {
    try {
      applyAction(deepClone(this.state), action, actor);
      return true;
    } catch {
      return false;
    }
  }

  /** Every legal action for `actor` right now (each one is checked against the real rules). */
  getValidActions(actor) {
    const s = this.state;
    const p = playerOf(s, actor);
    const candidates = [];
    const A = ACTIONS;

    if (s.winner || s.phase === Phases.GAME_OVER) return [];

    if (s.pendingSync.length > 0) {
      if (s.pendingSync[0].playerId !== p.id) return [];
      return [{ actionType: A.SYNC_DECLINE }, { actionType: A.SYNC_PAY }].filter(a => this.canDo(a, actor));
    }

    if (s.phase === Phases.SETUP) {
      if (!s.setupReady[actor]) {
        p.hand.filter(c => c.isAttackMove() || c.isDefenseMove())
          .forEach(c => candidates.push({ actionType: A.SETUP_PLACE, moveId: c.id, target: c.isAttackMove() ? 'attack' : 'defense' }));
        candidates.push({ actionType: A.SETUP_DONE });
      }
    } else if (s.phase === Phases.DEFENSE) {
      if (decisionMakerOf(s) === actor) {
        p.mat.defenseMoves.forEach(c => candidates.push({ actionType: A.DEFEND, moveId: c.id }));
        candidates.push({ actionType: A.NO_DEFENSE });
      }
    } else if (s.activePlayerIndex === actor) {
      if (s.phase === Phases.MAIN) {
        for (const c of p.hand) {
          if (c.isAttackMove() || c.isDefenseMove()) {
            candidates.push({ actionType: A.PLACE_MOVE, moveId: c.id, target: c.isAttackMove() ? 'attack' : 'defense' });
          }
          if (c.isItem()) candidates.push({ actionType: A.USE_ITEM, moveId: c.id });
          candidates.push({ actionType: A.SELL_CARD, moveId: c.id });
          candidates.push({ actionType: A.DISCARD_CARD, moveId: c.id });
        }
        [...p.mat.attackMoves, ...p.mat.defenseMoves]
          .forEach(c => candidates.push({ actionType: A.DISCARD_MAT, moveId: c.id }));
        if (p.heldItem) candidates.push({ actionType: A.DISCARD_HELD });
        candidates.push({ actionType: A.LEVEL_UP });
        STAT_NAMES.forEach(stat => candidates.push({ actionType: A.ALLOCATE_STAT, target: stat }));
        candidates.push({ actionType: A.DRAW_EXTRA });
        candidates.push({ actionType: A.REFINE });
        candidates.push({ actionType: A.END_MAIN });
      } else if (s.phase === Phases.ATTACK) {
        p.mat.attackMoves.forEach(c => candidates.push({ actionType: A.ATTACK, moveId: c.id, target: 'opponent' }));
        candidates.push({ actionType: A.SKIP_ATTACK });
      } else if (s.phase === Phases.TURN_END) {
        p.hand.forEach(c => candidates.push({ actionType: A.DISCARD_CARD, moveId: c.id }));
        candidates.push({ actionType: A.END_TURN });
      }
    }
    // Some actions offer optional choices: list each answer as its own action
    const expanded = candidates.flatMap(a => this.withOptionVariants(a, actor));
    return expanded.filter(a => this.canDo(a, actor));
  }

  /**
   * The action itself plus one variant per way of answering its questions (required questions are
   * always answered; optional ones are answered one at a time).
   */
  withOptionVariants(action, actor) {
    const questions = this.questions(action, actor);
    if (questions.length === 0) return [action];
    const values = (q) => (q.kind === 'pick' ? q.choices.map(c => c.value) : [true]);
    let bases = [{}];
    for (const q of questions.filter(x => x.required)) {
      bases = bases.flatMap(b => values(q).map(v => ({ ...b, [q.key]: v })));
    }
    const withOpts = (opts) => (Object.keys(opts).length ? { ...action, options: opts } : action);
    const out = [];
    for (const b of bases) {
      out.push(withOpts(b));
      for (const q of questions.filter(x => !x.required)) {
        for (const v of values(q)) out.push(withOpts({ ...b, [q.key]: v }));
      }
    }
    return out;
  }

  /**
   * The optional choices this action offers right now (Options.js): Rocky Helmet when defending,
   * Ember's "choose their defense", Knock Off's 3 AP, picking a card for HM / TM / Great Ball ...
   * Ask them in order, put the answers in action.options, then confirm and dispatch.
   * @returns {Array<{key, kind, required, title, text, cost, choices}>}
   */
  questions(action, actor = 0) {
    const s = this.state;
    const p = playerOf(s, actor);
    try {
      switch (action && action.actionType) {
        case ACTIONS.ATTACK: {
          const card = p.mat.attackMoves.find(c => c.id === action.moveId);
          return card ? Options.attackQuestions(s, actor, card) : [];
        }
        case ACTIONS.DEFEND: {
          const card = p.mat.defenseMoves.find(c => c.id === action.moveId);
          return card && s.phase === Phases.DEFENSE ? Options.defenseQuestions(s, actor, card) : [];
        }
        case ACTIONS.NO_DEFENSE:
          return s.phase === Phases.DEFENSE ? Options.defenseQuestions(s, actor, null) : [];
        case ACTIONS.USE_ITEM: {
          const card = p.hand.find(c => c.id === action.moveId);
          return card ? Options.itemQuestions(s, actor, card) : [];
        }
        case ACTIONS.REFINE:
          return Options.refineQuestions(s, actor);
        default:
          return [];
      }
    } catch {
      return [];
    }
  }

  /**
   * What would this action do? Used for confirmation pop-ups. Nothing is changed.
   * @returns {{ ok: boolean, reason?: string, title?: string, lines?: string[],
   *             cost?: {ep: number, ap: number}, output?: object }}
   */
  preview(action, actor = 0) {
    const live = this.state;
    const copy = deepClone(live);
    const snap = (st) => {
      const pl = playerOf(st, actor);
      return { ep: pl.ep, ap: pl.ap, hp: pl.pokemon.hp, level: pl.pokemon.level, statPoints: pl.pokemon.statPoints };
    };
    const before = snap(copy);
    try {
      applyAction(copy, action, actor);
    } catch (err) {
      return { ok: false, reason: err.message };
    }
    const after = snap(copy);
    const livePlayer = playerOf(live, actor);
    const card = [...livePlayer.hand, ...livePlayer.mat.attackMoves, ...livePlayer.mat.defenseMoves]
      .find(c => c.id === action.moveId) || null;

    let spentEp = before.ep - after.ep;
    let spentAp = before.ap - after.ap;
    const resources = () => {
      const bits = [];
      if (before.ep !== after.ep) bits.push(`EP: ${before.ep} → ${after.ep}`);
      if (before.ap !== after.ap) bits.push(`AP: ${before.ap} → ${after.ap}`);
      return bits.join('   ');
    };
    const costTitle = () => (spentEp > 0 && spentAp > 0 ? 'Confirm EP and AP Cost?'
      : spentEp > 0 ? 'Confirm EP Cost?' : spentAp > 0 ? 'Confirm AP Cost?' : null);

    let title = 'Confirm?';
    let lines = [];
    let output = null;

    switch (action.actionType) {
      case ACTIONS.PLACE_MOVE:
        title = costTitle() || 'Place Move?';
        lines = [`Place ${card.name} on your mat for ${spentEp} EP.`, `${resources()} (+${-spentAp} AP for placing)`];
        break;
      case ACTIONS.SELL_CARD:
        title = 'Sell Card?';
        lines = [`Sell ${card.name} for +${-spentEp} EP and +${-spentAp} AP.`, resources(), 'It goes face up into the discard pile.'];
        break;
      case ACTIONS.DISCARD_CARD:
      case ACTIONS.DISCARD_MAT:
        title = 'Discard Card?';
        lines = [`${card.name} goes to the discard pile.`, 'You do not gain any EP or AP.'];
        break;
      case ACTIONS.DISCARD_HELD:
        title = 'Discard Held Item?';
        lines = [`${livePlayer.heldItem.card.name} goes to the discard pile.`];
        break;
      case ACTIONS.USE_ITEM: {
        const plan = planItem(card, livePlayer, Options.cleanOptions(action.options));
        title = spentEp > 0 ? 'Confirm EP Cost?' : 'Use Item?';
        lines = [
          `Use ${card.name}${spentEp > 0 ? ` for ${spentEp} EP` : ''}.`,
          ...(spentEp > 0 ? [resources()] : []),
          ...plan.lines,
          plan.held ? 'It sits in your Held Item slot until it is used up or you discard it.' : 'The card goes to the discard pile.'
        ];
        break;
      }
      case ACTIONS.LEVEL_UP: {
        const gained = after.statPoints - before.statPoints;
        title = costTitle() || 'Level Up?';
        lines = [
          `Level Up to Level ${after.level}.${livePlayer.levelDiscount ? ' (Rare Candy: reduced cost)' : ''}`,
          resources(),
          `You gain ${gained} Stat Point${gained > 1 ? 's' : ''} and heal 3 HP.`
        ];
        break;
      }
      case ACTIONS.DRAW_EXTRA:
        title = 'Confirm EP Cost?';
        lines = [`Draw 1 extra card for ${spentEp} EP.`, resources()];
        break;
      case ACTIONS.REFINE:
        title = 'Confirm EP Cost?';
        lines = [`Refine your deck for ${spentEp} EP.`, resources(), 'You look at the top 3 cards, keep 1 and the other 2 go to the bottom.'];
        break;
      case ACTIONS.ATTACK: {
        // AP is paid when the attack resolves, so the cost comes from the card's real cost
        output = describeCard(card, livePlayer, playerOf(live, actor === 0 ? 1 : 0));
        const chosen = Options.cleanOptions(action.options);
        const extra = Options.optionCost(chosen, ['forceDefense', 'heal', 'headbutt', 'payHeadbutt']);
        const lens = chosen.scopeLens ? Options.OPTION_COSTS.scopeLens.ep : 0;
        spentAp = output.cost.cost + extra.ap;
        spentEp = lens;
        title = lens ? 'Confirm EP and AP Cost?' : 'Confirm AP Cost?';
        lines = [
          `Attack with ${card.name}.`,
          `Cost: ${spentAp} AP${extra.ap ? ` (${output.cost.cost} for the attack + ${extra.ap} for your extra choice)` : ''}. AP: ${before.ap} → ${before.ap - spentAp}`,
          ...(lens ? [`Scope Lens: ${lens} EP. EP: ${before.ep} → ${before.ep - lens}`] : []),
          'The AP is spent when the attack is made.'
        ];
        break;
      }
      case ACTIONS.DEFEND: {
        const attacker = playerOf(live, live.pendingAttack ? live.pendingAttack.attackerIndex : (actor === 0 ? 1 : 0));
        output = describeCard(card, livePlayer, attacker);
        const used = resolveUsedDefense(card, attacker.pokemon);
        const defenseCost = used.card
          ? defenseCostParts(livePlayer, used.card, { attackerPokemon: attacker.pokemon, copied: used.copied }).cost
          : 0;
        const extra = Options.optionCost(Options.cleanOptions(action.options), ['rockyHelmet', 'payKnockOff']);
        spentAp = defenseCost + extra.ap;
        title = 'Confirm AP Cost?';
        lines = [
          `Defend with ${card.name}.`,
          `Cost: ${spentAp} AP${extra.ap ? ` (${defenseCost} for the defense + ${extra.ap} for your extra choice)` : ''}. AP: ${before.ap} → ${before.ap - spentAp}`,
          'The AP is spent when the defense is used.'
        ];
        break;
      }
      case ACTIONS.NO_DEFENSE:
        title = costTitle() || 'No Defense?';
        lines = ['Take the attack without defending.', resources()].filter(Boolean);
        break;
      default:
        title = 'Confirm?';
        lines = [resources()].filter(Boolean);
    }
    return { ok: true, title, lines, output, cost: { ep: Math.max(0, spentEp), ap: Math.max(0, spentAp) } };
  }

  /**
   * The Synchronize question `actor` has to answer right now, or null:
   * { status, canPay, cost: 3, ep }. Umbreon's passive: pay 3 EP, or get the same status effect.
   */
  syncPrompt(actor = 0) {
    const entry = this.state.pendingSync[0];
    const p = playerOf(this.state, actor);
    if (!entry || entry.playerId !== p.id) return null;
    return { status: entry.status, canPay: p.ep >= 3, cost: 3, ep: p.ep };
  }

  /** Refine button state: can the player refine right now, and what does it cost? */
  refineStatus(actor = 0) {
    const p = this.preview({ actionType: ACTIONS.REFINE, options: { pick: 0 } }, actor);
    return { ok: p.ok, reason: p.reason || null, cost: { ep: Rules.REFINE_EP_COST, ap: 0 } };
  }

  /** Level Up button state: can the player level up right now, and what would it cost? */
  levelUpStatus(actor = 0) {
    const pl = playerOf(this.state, actor);
    const cost = pl.getLevelUpCost();
    const p = this.preview({ actionType: ACTIONS.LEVEL_UP }, actor);
    return { ok: p.ok, reason: p.reason || null, cost };
  }

  /** What does this card do for `actor` right now (damage / block parts, notes, real cost)? */
  cardInfo(cardOrId, actor = 0) {
    const pl = playerOf(this.state, actor);
    const opponent = playerOf(this.state, actor === 0 ? 1 : 0);
    const id = typeof cardOrId === 'string' ? cardOrId : cardOrId.id;
    const card = [...pl.hand, ...pl.mat.attackMoves, ...pl.mat.defenseMoves, ...pl.discardPile]
      .concat(pl.heldItem ? [pl.heldItem.card] : [])
      .find(c => c.id === id) || (typeof cardOrId === 'string' ? null : cardOrId);
    return describeCard(card, pl, opponent);
  }

  // --- Undo ---
  canUndo() { return this.undoStack.length > 0; }
  get undoLabel() { return this.undoStack.length ? this.undoStack[this.undoStack.length - 1].label : null; }
  undo() {
    const entry = this.undoStack.pop();
    if (!entry) return false;
    this.state = entry.state;
    return true;
  }

  /**
   * Developer helper: change a Pokémon's HP directly (to try Blaze or game over without playing
   * a whole match). Not a game action; it closes the undo window.
   */
  devAdjustHp(actor, delta) {
    const pk = playerOf(this.state, actor).pokemon;
    if (delta < 0) pk.takeDamage(-delta);
    else pk.heal(delta);
    this.undoStack = [];
    this.state.checkVictoryCondition();
  }
}

module.exports = Game;
module.exports.ACTIONS = ACTIONS;
module.exports.RULE_POKEMON = Object.keys(POKEMON);
