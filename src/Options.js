/**
 * Optional choices ("You may spend 3 additional AP ...", "Use Rocky Helmet?", "Pick a card").
 *
 * Some cards give the player a choice while an action is being made. The engine describes each
 * choice as a QUESTION, the player (or the opponent AI) answers it, and the answers travel with the
 * action in `action.options`:
 *
 *   { actionType: 'ATTACK', moveId: 'ember', target: 'opponent', options: { forceDefense: 'fly' } }
 *   { actionType: 'DEFEND', moveId: 'fly', options: { rockyHelmet: true } }
 *
 * Question:  { key, kind: 'confirm' | 'pick', required?, title, text, cost?: {ap, ep}, choices?: [{ value, label, cardId? }] }
 *   (choices with a cardId are cards: the UI shows them as cards in an overlay)
 *   confirm  answer true (do it) or leave it out / false (don't)
 *   pick     answer one of the choice values; `required: false` questions may be left out
 *
 * The UI asks the questions that game.questions(action) returns, in order, before the final
 * "Confirm" pop-up. The engine re-checks the answers itself (checkOptions), so a wrong answer
 * can never slip through.
 */

const { StatusEffects } = require('./Constants');
const { getTypingModifier } = require('./TypeChart');
const { statusList, statusName, resolveUsedDefense, defenseCostParts } = require('./CardEffects');

/** AP / EP each option costs. `transfer` = the AP is handed to the opponent instead of being lost. */
const OPTION_COSTS = Object.freeze({
  forceDefense: { ap: 2 },                     // Ember: choose the target's defense move
  heal: { ap: 3 },                             // Fire Spin: heal 2 HP
  headbutt: { ap: 3 },                         // Headbutt: the target cannot attack unless they pay
  payHeadbutt: { ap: 3, transfer: true },      // paying the Headbutt AP back
  scopeLens: { ep: 1 },                        // attacking with Scope Lens from your hand
  rockyHelmet: { ap: 1 },                      // defending with the held Rocky Helmet
  escapeRope: { ep: 2 },                       // defending with Escape Rope from your hand
  payKnockOff: { ap: 3, transfer: true }       // Knock Off: pay the attacker 3 AP
});

const playerOf = (state, index) => (index === 0 ? state.player1 : state.player2);

/** Total AP / EP an option set costs (only options whose key is in `keys`). */
function optionCost(options, keys) {
  const total = { ap: 0, ep: 0 };
  for (const key of keys) {
    if (options && options[key] && OPTION_COSTS[key]) {
      total.ap += OPTION_COSTS[key].ap || 0;
      total.ep += OPTION_COSTS[key].ep || 0;
    }
  }
  return total;
}

const confirm = (key, title, text, extra = {}) => ({
  key, kind: 'confirm', required: false, title, text, cost: { ap: OPTION_COSTS[key]?.ap || 0, ep: OPTION_COSTS[key]?.ep || 0 }, ...extra
});

const cardChoices = (cards) => {
  const seen = new Set();
  return cards.filter(c => !seen.has(c.id) && seen.add(c.id)).map(c => ({ value: c.id, label: c.name, cardId: c.id }));
};

/** Questions for attacking with `attackCard` (asked before the attack is declared). */
function attackQuestions(state, actor, attackCard) {
  const A = playerOf(state, actor);
  const D = playerOf(state, actor === 0 ? 1 : 0);
  const questions = [];

  if (A.fx.thisTurn.headbutt) {
    questions.push(confirm('payHeadbutt', 'Headbutt',
      'Headbutt: you cannot attack this turn unless you pay your opponent 3 AP. Pay 3 AP?', { required: true }));
  }

  switch (attackCard && attackCard.id) {
    case 'ember':
      if (D.mat.defenseMoves.length > 0) {
        questions.push({
          key: 'forceDefense', kind: 'pick', required: false, title: 'Ember',
          text: 'Spend 2 additional AP to choose which defense move your target uses?',
          cost: { ap: 2, ep: 0 },
          choices: cardChoices(D.mat.defenseMoves)
        });
      }
      break;
    case 'fireSpin':
      if (!A.pokemon.hasStatusEffect(StatusEffects.POISON) && A.pokemon.hp < A.pokemon.maxHp) {
        questions.push(confirm('heal', 'Fire Spin', 'Spend 3 additional AP to heal 2 HP?'));
      }
      break;
    case 'headbutt':
      questions.push(confirm('headbutt', 'Headbutt',
        'Spend 3 additional AP? If you do, the target cannot attack on their next turn unless they pay you 3 AP.'));
      break;
    case 'psychoShift': {
      const mine = statusList(A.pokemon);
      if (mine.length > 1 && !(A.fx.lastAttack && A.fx.lastAttack.id === 'psychoShift')) {
        questions.push({
          key: 'psychoShift', kind: 'pick', required: true, title: 'Psycho Shift',
          text: 'Which of your status effects do you want to transfer to the target?',
          choices: mine.map(s => ({ value: s, label: statusName(s) }))
        });
      }
      break;
    }
    default:
  }

  // Scope Lens (from the hand): "Use when attacking. If you have a type advantage, deal 2 extra damage"
  const lens = A.hand.find(c => c.id === 'scopeLens');
  if (lens && attackCard && A.ep >= lens.epCost && A.itemsUsedThisTurn < 1) {
    const asleep = A.pokemon.hasStatusEffect(StatusEffects.SLEEP);
    const advantage = A.fx.airBalloon || getTypingModifier(attackCard.element, D.pokemon.type) > 0;
    if (advantage && !asleep) {
      questions.push(confirm('scopeLens', 'Scope Lens',
        'Use Scope Lens for 1 EP? You have a type advantage, so this attack deals 2 extra damage.'));
    }
  }
  return questions;
}

/**
 * Questions for answering the pending attack with `defenseCard` (or null for no defense).
 * Held Rocky Helmet comes first, as it is asked before the defense card itself is confirmed.
 */
function defenseQuestions(state, actor, defenseCard) {
  const D = playerOf(state, actor);
  const pending = state.pendingAttack;
  const questions = [];
  if (!pending) return questions;
  const A = playerOf(state, pending.attackerIndex);

  // AP the defender has left after paying for the defense card itself
  let apLeft = D.ap;
  let used = null;
  if (defenseCard) {
    const resolved = resolveUsedDefense(defenseCard, A.pokemon);
    if (resolved.card) {
      used = resolved.card;
      apLeft -= defenseCostParts(D, resolved.card, { attackerPokemon: A.pokemon, copied: resolved.copied }).cost;
    }
  }

  if (D.heldItem && D.heldItem.card.id === 'rockyHelmet' && apLeft >= OPTION_COSTS.rockyHelmet.ap) {
    questions.push(confirm('rockyHelmet', 'Rocky Helmet',
      'Pay 1 AP to use Rocky Helmet? You deal 1 damage to the attacking Pokémon.'));
  }

  const rope = D.hand.find(c => c.id === 'escapeRope');
  if (rope && D.ep >= rope.epCost) {
    questions.push(confirm('escapeRope', 'Escape Rope', 'Use Escape Rope for 2 EP? You evade all damage from this attack.'));
  }

  if (pending.attackCard.id === 'knockOff' && apLeft >= OPTION_COSTS.payKnockOff.ap) {
    questions.push(confirm('payKnockOff', 'Knock Off',
      'Pay your opponent 3 AP? If you do, Knock Off deals only 1 damage instead of 3.'));
  }

  if (used && used.id === 'refresh') {
    const mine = statusList(D.pokemon);
    if (mine.length > 1 && !(D.fx.lastDefense && D.fx.lastDefense.id === 'refresh')) {
      questions.push({
        key: 'cure', kind: 'pick', required: true, title: 'Refresh',
        text: 'Which status effect do you want to cure?',
        choices: mine.map(s => ({ value: s, label: statusName(s) }))
      });
    }
  }
  return questions;
}

/** Questions for using an item from the hand (HM / TM / Great Ball / Poke Ball need a card picked). */
function itemQuestions(state, actor, card) {
  const P = playerOf(state, actor);
  if (!card) return [];
  switch (card.id) {
    case 'hm': {
      const choices = cardChoices(P.deck.cards.filter(c => c.isAttackMove()));
      return choices.length ? [{ key: 'pick', kind: 'pick', required: true, title: 'HM', text: 'Search your deck: which attack move do you want?', choices }] : [];
    }
    case 'tm': {
      const choices = cardChoices(P.deck.cards.filter(c => c.isDefenseMove()));
      return choices.length ? [{ key: 'pick', kind: 'pick', required: true, title: 'TM', text: 'Search your deck: which defense move do you want?', choices }] : [];
    }
    case 'greatBall': {
      const top = P.peekDeck(5);
      return top.length ? [refineQuestion('Great Ball', top)] : [];
    }
    case 'pokeBall': {
      const mat = [...P.mat.attackMoves, ...P.mat.defenseMoves];
      return mat.length ? [{
        key: 'pick', kind: 'pick', required: true, title: 'Poke Ball',
        text: 'Which active move do you want to return to your hand?', choices: cardChoices(mat)
      }] : [];
    }
    default:
      return [];
  }
}

/** Refine: look at the top cards, keep one (the choice value is the position in the deck, 0 = top). */
function refineQuestion(title, top) {
  return {
    key: 'pick', kind: 'pick', required: true, title,
    text: `Refine: look at the top ${top.length} card${top.length > 1 ? 's' : ''} of your deck. Which one do you keep? The rest go to the bottom.`,
    choices: top.map((c, i) => ({ value: i, label: c.name, cardId: c.id }))
  };
}

function refineQuestions(state, actor) {
  const top = playerOf(state, actor).peekDeck(3);
  return top.length ? [refineQuestion('Refine', top)] : [];
}

/**
 * Make sure `options` answers `questions` properly. Throws an Error with a readable message if an
 * answer is unknown, not one of the choices, or a required question is unanswered.
 */
function checkOptions(questions, options) {
  const given = options || {};
  for (const key of Object.keys(given)) {
    const q = questions.find(x => x.key === key);
    const value = given[key];
    if (!q) {
      if (value === false || value === undefined || value === null) continue;   // "no" to something that isn't being asked
      throw new Error(`"${key}" is not an option right now.`);
    }
    if (q.kind === 'pick' && value !== undefined && value !== null && !q.choices.some(ch => ch.value === value)) {
      throw new Error(`"${value}" is not one of the choices for ${q.title}.`);
    }
  }
  for (const q of questions) {
    if (q.required && (given[q.key] === undefined || given[q.key] === null || given[q.key] === false)) {
      throw new Error(q.kind === 'pick' ? `Choose an answer: ${q.text}` : q.text);
    }
  }
}

/** Options with "no" answers dropped, so card code can just test `opt.key`. */
function cleanOptions(options) {
  const out = {};
  for (const [k, v] of Object.entries(options || {})) {
    if (v !== false && v !== undefined && v !== null) out[k] = v;
  }
  return out;
}

module.exports = {
  OPTION_COSTS,
  optionCost,
  attackQuestions,
  defenseQuestions,
  itemQuestions,
  refineQuestions,
  checkOptions,
  cleanOptions
};
