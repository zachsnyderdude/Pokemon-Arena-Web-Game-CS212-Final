/**
 * Card effect text: every attack and defense card in cards.json does what its printed Effect says.
 * (Items and held items are at the bottom.) Each test sets up a small duel and plays real actions
 * through Game.dispatch, so the whole engine (validation, costs, damage, effects) is exercised.
 *
 * Setup: player 0 ("A") attacks, player 1 ("D") defends. Both Pokémon are NORMAL type so type
 * advantages never interfere unless a test sets one on purpose. All stats start at 0.
 */

const path = require('path');
const cardData = require(path.join('..', 'public', 'assets', 'cards.json'));
const Game = require('../src/Game');
const Card = require('../src/Card');
const { StatusEffects: S, Tokens: T } = require('../src/Constants');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function findData(id, group) {
  const groups = group ? [group] : Object.keys(cardData).filter(k => k !== '_meta');
  for (const g of groups) {
    const sec = cardData[g];
    if (sec && sec[id]) return sec[id];
  }
  throw new Error(`No card "${id}"`);
}
const card = (id, group) => Card.fromData(findData(id, group));

/** A made-up attack card, to give the defense cards something simple to defend against. */
const plain = ({ ap = 3, dmg = 4, special = false, element = 'NORMAL', id = 'plain' } = {}) => new Card({
  id, name: 'Plain Attack', type: 'ATTACK_MOVE', subType: special ? 'SPECIAL_ATTACK' : 'ATTACK',
  element, baseDamage: dmg, apCost: ap
});

class Scn {
  constructor(aPk = 'charizard', dPk = 'charizard') {
    this.game = Game.create({ cardData, pokemon: [aPk, dPk], rng: mulberry32(11) });
    this.game.dispatch({ actionType: 'SETUP_DONE' }, 0);
    this.game.dispatch({ actionType: 'SETUP_DONE' }, 1);
    this.A = this.game.player(0);
    this.D = this.game.player(1);
    for (const p of [this.A, this.D]) {
      p.pokemon.type = 'NORMAL';
      p.hand = [];
      p.ap = 30;
      p.ep = 20;
    }
    this.a = this.A.pokemon;
    this.d = this.D.pokemon;
  }

  /** Put a card on the player's mat (cards are ids from cards.json, or Card objects). */
  mat(player, c, group) {
    const cd = typeof c === 'string' ? card(c, group) : c;
    (cd.isAttackMove() ? player.mat.attackMoves : player.mat.defenseMoves).push(cd);
    return cd;
  }

  refill() {
    for (const p of [this.A, this.D]) { p.ap = 30; p.ep = 20; }
  }

  /** A attacks with `atk`; D answers with `def` (a defense card id/Card on D's mat) or no defense. */
  attack(atk, { def = null, aOpt, dOpt, defGroup, atkGroup } = {}) {
    const a = typeof atk === 'string'
      ? (this.A.mat.attackMoves.find(c => c.id === atk) || this.mat(this.A, atk, atkGroup)) : (this.A.mat.attackMoves.includes(atk) ? atk : this.mat(this.A, atk));
    const s = this.game.state;
    s.phase = 'ATTACK';
    s.activePlayerIndex = 0;
    this.game.dispatch({ actionType: 'ATTACK', moveId: a.id, target: 'opponent', options: aOpt }, 0);
    return this.defend(def, { dOpt, defGroup });
  }

  defend(def, { dOpt, defGroup } = {}) {
    if (def) {
      const d = typeof def === 'string'
        ? (this.D.mat.defenseMoves.find(c => c.id === def) || this.mat(this.D, def, defGroup)) : (this.D.mat.defenseMoves.includes(def) ? def : this.mat(this.D, def));
      this.game.dispatch({ actionType: 'DEFEND', moveId: d.id, options: dOpt }, 1);
    } else {
      this.game.dispatch({ actionType: 'NO_DEFENSE', options: dOpt }, 1);
    }
    return this.game.state.combatLog[this.game.state.combatLog.length - 1].result;
  }

  /** Finish the current turn (the next player's upkeep runs). */
  endTurn() {
    const s = this.game.state;
    const cur = s.activePlayer;
    while (cur.hand.length > 5) cur.discardFromHand(cur.hand[0].id);
    s.phase = 'TURN_END';
    this.game.dispatch({ actionType: 'END_TURN' }, s.activePlayerIndex);
  }

  /** A's turn -> D's turn -> A's turn again. */
  fullRound() {
    this.endTurn();
    this.endTurn();
    this.refill();
  }

  get dHp() { return this.d.hp; }
  get aHp() { return this.a.hp; }
}

const tokens = (pk, t) => pk.getTokenCount(t);

describe('Effect coverage', () => {
  const Fx = require('../src/CardEffects');

  test('every attack and defense card in cards.json has an effect handler', () => {
    const missing = [];
    for (const group of Object.keys(cardData).filter(k => k !== '_meta' && k !== 'itemCards' && k !== 'tokens')) {
      for (const c of Object.values(cardData[group])) {
        if (c.cardType === 'attack' || c.cardType === 'specialAttack') {
          if (!Fx.ATTACK[c.id]) missing.push(c.id);
        } else if (c.cardType === 'defense' || c.cardType === 'specialDefense') {
          if (!Fx.DEFENSE[c.id]) missing.push(c.id);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  test('every item card is either implemented or explained (no "not implemented" item)', () => {
    const { planItem } = require('../src/ItemEffects');
    const s = new Scn();
    const unimplemented = [];
    for (const c of Object.values(cardData.itemCards).filter(x => x.cardType === 'item')) {
      const plan = planItem(Card.fromData(c), s.A, {});
      if (!plan.ok && /isn't implemented/.test(plan.reason)) unimplemented.push(c.id);
    }
    expect(unimplemented).toEqual([]);
  });

  test('card ids are unique (the two Taunt cards have different ids)', () => {
    const seen = new Set();
    const dupes = [];
    for (const group of Object.keys(cardData).filter(k => k !== '_meta' && k !== 'tokens')) {
      for (const c of Object.values(cardData[group])) {
        if (seen.has(c.id)) dupes.push(c.id);
        seen.add(c.id);
      }
    }
    expect(dupes).toEqual([]);
  });
});

// ═════════════════════════ Charizard attacks ═════════════════════════
describe('Charizard attack cards', () => {
  test('Air Cutter: 4 damage instead if the target has more than 5 EP', () => {
    const rich = new Scn(); rich.D.ep = 6; rich.attack('airCutter');
    expect(rich.dHp).toBe(20 - 4);
    const poor = new Scn(); poor.D.ep = 5; poor.attack('airCutter');
    expect(poor.dHp).toBe(20 - 2);
  });

  test('Air Slash: with a type advantage, apply Bleed', () => {
    const adv = new Scn(); adv.d.type = 'GRASS'; adv.attack('airSlash');
    expect(adv.d.hasStatusEffect(S.BLEED)).toBe(true);
    const neutral = new Scn(); neutral.attack('airSlash');
    expect(neutral.d.hasStatusEffect(S.BLEED)).toBe(false);
  });

  test('Dragon Claw: removes all Defense and Attack Boost tokens from the target when it deals damage', () => {
    const s = new Scn();
    s.d.addToken(T.DEFENSE_BOOST); s.d.addToken(T.ATTACK_BOOST); s.d.addToken(T.ATTACK_BOOST);
    s.attack('dragonClaw');
    expect(s.d.hasToken(T.DEFENSE_BOOST)).toBe(false);
    expect(s.d.hasToken(T.ATTACK_BOOST)).toBe(false);
  });

  test('Ember: for 2 more AP the attacker chooses the target\'s defense move', () => {
    const s = new Scn();
    s.mat(s.D, 'growl'); s.mat(s.D, 'leer');
    const ap = s.A.ap;
    const ember = s.mat(s.A, 'ember');
    s.game.state.phase = 'ATTACK';
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'ember', target: 'opponent', options: { forceDefense: 'leer' } }, 0);
    expect(() => s.game.dispatch({ actionType: 'NO_DEFENSE' }, 1)).toThrow(/must defend with Leer/);
    expect(() => s.game.dispatch({ actionType: 'DEFEND', moveId: 'growl' }, 1)).toThrow(/must defend with Leer/);
    s.game.dispatch({ actionType: 'DEFEND', moveId: 'leer' }, 1);
    expect(s.A.ap).toBe(ap - ember.apCost - 2);
    expect(tokens(s.a, T.DEFENSE_DRAIN)).toBe(1);   // Leer's own effect hit the attacker
  });

  test('Ember: the choice is only a question when the target has a defense move', () => {
    const s = new Scn();
    s.mat(s.A, 'ember');
    expect(s.game.questions({ actionType: 'ATTACK', moveId: 'ember' }, 0)).toEqual([]);
    s.mat(s.D, 'growl');
    const q = s.game.questions({ actionType: 'ATTACK', moveId: 'ember' }, 0);
    expect(q.length).toBe(1);
    expect(q[0]).toMatchObject({ key: 'forceDefense', kind: 'pick', cost: { ap: 2 } });
  });

  test('Fire Blast: applies Burn if the move used before it was Flying type', () => {
    const yes = new Scn(); yes.A.fx.lastMove = { id: 'fly', element: 'FLYING' }; yes.attack('fireBlast');
    expect(yes.d.hasStatusEffect(S.BURN)).toBe(true);
    const no = new Scn(); no.A.fx.lastMove = { id: 'x', element: 'FIRE' }; no.attack('fireBlast');
    expect(no.d.hasStatusEffect(S.BURN)).toBe(false);
  });

  test('Fire Spin: for 3 more AP, heal 2 HP', () => {
    const s = new Scn(); s.a.hp = 10;
    const ap = s.A.ap;
    const fs = s.mat(s.A, 'fireSpin');
    s.attack(fs, { aOpt: { heal: true } });
    expect(s.aHp).toBe(12);
    expect(s.A.ap).toBe(ap - fs.apCost - 3);
    const no = new Scn(); no.a.hp = 10; no.attack('fireSpin');
    expect(no.aHp).toBe(10);
  });

  test('Flame Charge: gain 3 Attack Boost tokens', () => {
    const s = new Scn(); s.attack('flameCharge');
    expect(tokens(s.a, T.ATTACK_BOOST)).toBe(3);
  });

  test('Flamethrower: 4 damage instead if the target is Burned', () => {
    const burned = new Scn(); burned.d.addStatusEffect(S.BURN); burned.attack('flamethrower');
    expect(burned.dHp).toBe(20 - 4);
    const fresh = new Scn(); fresh.attack('flamethrower');
    expect(fresh.dHp).toBe(20 - 2);
  });

  test('Heat Wave: applies Burn if the target has a Grass type move on their mat', () => {
    const yes = new Scn();
    yes.mat(yes.D, new Card({ id: 'leaf', name: 'Leaf', type: 'DEFENSE_MOVE', subType: 'DEFENSE', element: 'GRASS', apCost: 1, baseBlock: 1 }));
    yes.attack('heatWave');
    expect(yes.d.hasStatusEffect(S.BURN)).toBe(true);
    const no = new Scn(); no.attack('heatWave');
    expect(no.d.hasStatusEffect(S.BURN)).toBe(false);
  });

  test('Hurricane: applies Confusion if the target has any status effects or tokens', () => {
    const tok = new Scn(); tok.d.addToken(T.AP_BOOST); tok.attack('hurricane');
    expect(tok.d.hasStatusEffect(S.CONFUSION)).toBe(true);
    const st = new Scn(); st.d.addStatusEffect(S.BLEED); st.attack('hurricane');
    expect(st.d.hasStatusEffect(S.CONFUSION)).toBe(true);
    const none = new Scn(); none.attack('hurricane');
    expect(none.d.hasStatusEffect(S.CONFUSION)).toBe(false);
  });
});

// ═════════════════════════ Charizard defense cards ═════════════════════════
describe('Charizard defense cards', () => {
  test('Aerial Ace: reduce the incoming damage by 1 if the attack cost 5 or more AP', () => {
    const heavy = new Scn(); heavy.attack(plain({ ap: 5 }), { def: 'aerialAce' });
    expect(heavy.dHp).toBe(20 - (4 - 2 - 1));
    const light = new Scn(); light.attack(plain({ ap: 4 }), { def: 'aerialAce' });
    expect(light.dHp).toBe(20 - (4 - 2));
  });

  test('Blast Burn: costs 4 AP instead of 6 with a type advantage', () => {
    const adv = new Scn(); adv.a.type = 'GRASS';
    const apBefore = adv.D.ap;
    adv.attack(plain(), { def: 'blastBurn' });
    expect(apBefore - adv.D.ap).toBe(4);
    const neutral = new Scn();
    const ap2 = neutral.D.ap;
    neutral.attack(plain(), { def: 'blastBurn' });
    expect(ap2 - neutral.D.ap).toBe(6);
  });

  test('Dragon Pulse: deals 1 damage back to the attacking Pokémon', () => {
    const s = new Scn(); s.attack(plain(), { def: 'dragonPulse' });
    expect(s.aHp).toBe(19);
  });

  test('Fly: gain an AP Boost token if you defend against a physical attack (Defense stat)', () => {
    const phys = new Scn(); phys.attack(plain(), { def: 'fly' });
    expect(tokens(phys.d, T.AP_BOOST)).toBe(1);
    const spec = new Scn(); spec.attack(plain({ special: true }), { def: 'fly' });
    expect(spec.d.hasToken(T.AP_BOOST)).toBe(false);
  });

  test('Overheat: the attacker\'s Sp Atk stat bonus does not apply', () => {
    const s = new Scn(); s.a.stats.specialAttack = 6;
    s.attack(plain({ special: true }), { def: 'overheat' });
    expect(s.dHp).toBe(20 - (4 - 2));
    const base = new Scn(); base.a.stats.specialAttack = 6;
    base.attack(plain({ special: true }), { def: 'lightScreen' });   // same effect, 2 block
    expect(base.dHp).toBe(20 - (4 - 2));
    const without = new Scn(); without.a.stats.specialAttack = 6;
    without.attack(plain({ special: true }), { def: 'scaryFace' });   // no stat protection: +4 from the stat
    expect(without.dHp).toBe(20 - (4 - 2 + 4));
  });

  test('Will-O-Wisp: Burns the attacker if their attack made physical contact', () => {
    const phys = new Scn(); phys.attack(plain(), { def: 'willOWisp' });
    expect(phys.a.hasStatusEffect(S.BURN)).toBe(true);
    const spec = new Scn(); spec.attack(plain({ special: true }), { def: 'willOWisp' });
    expect(spec.a.hasStatusEffect(S.BURN)).toBe(false);
  });
});

// ═════════════════════════ Gengar attacks ═════════════════════════
describe('Gengar attack cards', () => {
  test('Acid Spray: Poison if the target dealt 3 or more damage last turn', () => {
    const yes = new Scn('gengar'); yes.D.fx.lastTurnDamageDealt = 3; yes.attack('acidSpray');
    expect(yes.d.hasStatusEffect(S.POISON)).toBe(true);
    const no = new Scn('gengar'); no.D.fx.lastTurnDamageDealt = 2; no.attack('acidSpray');
    expect(no.d.hasStatusEffect(S.POISON)).toBe(false);
  });

  test('Acid Spray: remembers the damage the target dealt during their own last turn', () => {
    const s = new Scn('gengar', 'charizard');
    s.endTurn();                                      // D's turn
    const hit = s.D; hit.mat.attackMoves.push(plain({ dmg: 4 }));
    s.game.state.phase = 'ATTACK';
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'plain' }, 1);
    s.game.dispatch({ actionType: 'NO_DEFENSE' }, 0);
    s.endTurn();                                      // D's turn ends -> A's turn
    expect(s.D.fx.lastTurnDamageDealt).toBe(4);
    s.refill();
    s.attack('acidSpray');
    expect(s.d.hasStatusEffect(S.POISON)).toBe(true);
  });

  test('Dark Pulse: after 4+ damage you cannot attack with 5+ AP moves next turn', () => {
    const s = new Scn('gengar');
    s.attack('darkPulse');
    expect(s.dHp).toBe(20 - 4);
    s.fullRound();
    s.mat(s.A, plain({ ap: 5, id: 'heavy' }));
    s.mat(s.A, plain({ ap: 4, id: 'light' }));
    s.game.state.phase = 'ATTACK';
    expect(() => s.game.dispatch({ actionType: 'ATTACK', moveId: 'heavy' }, 0)).toThrow(/5 or more AP/);
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'light' }, 0);
    expect(s.game.phase).toBe('DEFENSE');
  });

  test('Hex: 4 damage instead if the target has a status effect', () => {
    const yes = new Scn('gengar'); yes.d.addStatusEffect(S.SLEEP); yes.attack('hex');
    expect(yes.dHp).toBe(20 - 4);
    const no = new Scn('gengar'); no.attack('hex');
    expect(no.dHp).toBe(20 - 2);
  });

  test('Lick: Paralysis if the user defended with a Normal type move', () => {
    const yes = new Scn('gengar'); yes.A.fx.lastDefense = { id: 'growl', element: 'NORMAL' }; yes.attack('lick');
    expect(yes.d.hasStatusEffect(S.PARALYSIS)).toBe(true);
    const no = new Scn('gengar'); no.A.fx.lastDefense = { id: 'x', element: 'GHOST' }; no.attack('lick');
    expect(no.d.hasStatusEffect(S.PARALYSIS)).toBe(false);
    const never = new Scn('gengar'); never.attack('lick');
    expect(never.d.hasStatusEffect(S.PARALYSIS)).toBe(false);
  });

  test('Poison Jab: Poison if you did damage with your Atk stat', () => {
    const yes = new Scn('gengar'); yes.a.stats.attack = 2; yes.attack('poisonJab');
    expect(yes.dHp).toBe(20 - 3);
    expect(yes.d.hasStatusEffect(S.POISON)).toBe(true);
    const no = new Scn('gengar'); no.attack('poisonJab');
    expect(no.d.hasStatusEffect(S.POISON)).toBe(false);
  });

  test('Shadow Ball: the defender\'s Sp Def stat does not apply', () => {
    const s = new Scn('gengar'); s.d.stats.specialDefense = 6; s.attack('shadowBall');
    expect(s.dHp).toBe(20 - 3);
    const compare = new Scn('gengar'); compare.d.stats.specialDefense = 6; compare.attack('sludgeBomb');
    expect(compare.dHp).toBe(20);   // 3 damage - 4 from the Sp Def stat = nothing
  });

  test('Shadow Claw: 2 extra damage if the target has 3 or less AP remaining', () => {
    const low = new Scn('gengar'); low.D.ap = 3; low.attack('shadowClaw');
    expect(low.dHp).toBe(20 - 5);
    const high = new Scn('gengar'); high.D.ap = 4; high.attack('shadowClaw');
    expect(high.dHp).toBe(20 - 3);
  });

  test('Shadow Punch: 3 damage instead if the target has no stat points in Def', () => {
    const none = new Scn('gengar'); none.attack('shadowPunch');
    expect(none.dHp).toBe(20 - 3);
    const some = new Scn('gengar'); some.d.stats.defense = 2; some.attack('shadowPunch');
    expect(some.dHp).toBe(20);   // 1 damage - 1 from the Defense stat
  });

  test('Sludge Bomb: Poisoned with a type advantage', () => {
    const adv = new Scn('gengar'); adv.d.type = 'GRASS'; adv.attack('sludgeBomb');
    expect(adv.d.hasStatusEffect(S.POISON)).toBe(true);
    const neutral = new Scn('gengar'); neutral.attack('sludgeBomb');
    expect(neutral.d.hasStatusEffect(S.POISON)).toBe(false);
  });

  test('Sludge Wave: gain an AP and EP Boost token if the defender is Poisoned', () => {
    const yes = new Scn('gengar'); yes.d.addStatusEffect(S.POISON); yes.attack('sludgeWave');
    expect(tokens(yes.a, T.AP_BOOST)).toBe(1);
    expect(tokens(yes.a, T.EP_BOOST)).toBe(1);
    const no = new Scn('gengar'); no.attack('sludgeWave');
    expect(no.a.hasToken(T.AP_BOOST)).toBe(false);
  });
});

// ═════════════════════════ Gengar defense cards ═════════════════════════
describe('Gengar defense cards', () => {
  test('Confuse Ray: the attacker takes 1 of the damage points (if more than 1 is dealt)', () => {
    const s = new Scn('gengar', 'charizard'); s.attack(plain(), { def: null });
    const hit = new Scn('charizard', 'gengar');
    hit.attack(plain(), { def: 'confuseRay' });   // 4 - 1 = 3 damage: D takes 2, A takes 1
    expect(hit.dHp).toBe(20 - 2);
    expect(hit.aHp).toBe(20 - 1);
    const small = new Scn('charizard', 'gengar');
    small.attack(plain({ dmg: 2 }), { def: 'confuseRay' });   // 2 - 1 = 1 damage: nothing reflected
    expect(small.dHp).toBe(19);
    expect(small.aHp).toBe(20);
  });

  test('Curse: the target cannot use their passive next turn (not twice in a row)', () => {
    const s = new Scn('charizard', 'gengar');
    s.attack(plain(), { def: 'curse' });
    expect(s.A.fx.nextTurn.passiveOff).toBe(true);
    s.fullRound();
    expect(s.a.passiveOff).toBe(true);
    // Blaze is the passive that would have worked
    s.a.hp = 5;
    expect(s.a.isBlazeActive()).toBe(false);
    s.endTurn();
    expect(s.a.passiveOff).toBe(false);
    expect(s.a.isBlazeActive()).toBe(true);
    // used again right after: no effect
    const again = new Scn('charizard', 'gengar');
    again.D.fx.lastDefense = { id: 'curse', element: 'GHOST' };
    again.attack(plain(), { def: 'curse' });
    expect(again.A.fx.nextTurn.passiveOff).toBeUndefined();
  });

  test('Nasty Plot: you gain 2 Attack Boost tokens', () => {
    const s = new Scn('charizard', 'gengar'); s.attack(plain(), { def: 'nastyPlot' });
    expect(tokens(s.d, T.ATTACK_BOOST)).toBe(2);
  });

  test('Perish Song: used again, everyone loses 4 AP (then it resets)', () => {
    const s = new Scn('charizard', 'gengar');
    s.attack(plain(), { def: 'perishSong' });
    expect(s.D.fx.perishArmed).toBe(true);
    s.fullRound();
    const aAp = s.A.ap, dAp = s.D.ap;
    s.attack(plain(), { def: 'perishSong' });
    expect(s.D.fx.perishArmed).toBe(false);
    expect(s.A.ap).toBe(aAp - 3 - 4);           // the plain attack costs 3
    expect(s.D.ap).toBe(dAp - 6 - 4);           // Perish Song costs 6
  });

  test('Taunt (Gengar): the target cannot defend the next time they are attacked', () => {
    const s = new Scn('charizard', 'gengar');
    s.attack(plain(), { def: 'taunt', defGroup: 'gengarsCards' });
    expect(s.A.fx.cannotDefend).toBe(true);
    // my turn is over; now D attacks A, and A cannot defend
    s.endTurn();
    s.mat(s.A, 'growl');
    s.D.mat.attackMoves.push(plain({ id: 'hit' }));
    s.game.state.phase = 'ATTACK';
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'hit' }, 1);
    expect(() => s.game.dispatch({ actionType: 'DEFEND', moveId: 'growl' }, 0)).toThrow(/Taunt/);
    s.game.dispatch({ actionType: 'NO_DEFENSE' }, 0);
    expect(s.A.fx.cannotDefend).toBe(false);
  });

  test('Toxic Spikes: used again in succession it defends +1 more each time (up to 3)', () => {
    const s = new Scn('charizard', 'gengar');
    const blocks = [];
    for (let i = 0; i < 6; i++) {
      s.refill(); s.a.hp = 20; s.d.hp = 20;
      s.attack(plain({ dmg: 10 }), { def: 'toxicSpikes' });
      blocks.push(10 - (20 - s.dHp));
      s.fullRound();
    }
    expect(blocks).toEqual([1, 2, 3, 4, 4, 4]);
  });
});

// ═════════════════════════ Pikachu attacks ═════════════════════════
describe('Pikachu attack cards', () => {
  test('Agility: your next attack move costs 1 less AP', () => {
    const s = new Scn('pikachu'); s.attack('agility');
    expect(s.A.attackApDiscount).toBe(1);
    s.fullRound();
    const hit = s.mat(s.A, plain({ ap: 3 }));
    const ap = s.A.ap;
    s.attack(hit);
    expect(ap - s.A.ap).toBe(2);
    expect(s.A.attackApDiscount).toBe(0);
  });

  test('Charge Beam: Sp Atk +4 until your next attack; not twice in a row', () => {
    const s = new Scn('pikachu'); s.attack('chargeBeam');
    expect(s.A.fx.spAtkBoost).toBe(4);
    s.fullRound();
    const hit = s.mat(s.A, plain({ special: true, dmg: 2 }));
    s.attack(hit);
    expect(s.dHp).toBe(20 - 2 - 2 - 2);   // Charge Beam 2, then 2 + 2 from the raised Sp Atk (4 points = +2)
    expect(s.A.fx.spAtkBoost).toBe(0);
    const again = new Scn('pikachu');
    again.A.fx.lastAttack = { id: 'chargeBeam', element: 'ELECTRIC', turn: 0 };
    again.attack('chargeBeam');
    expect(again.A.fx.spAtkBoost).toBe(0);
  });

  test('Electro Ball: +1 damage if your Sp Atk stat is higher than the target\'s', () => {
    const yes = new Scn('pikachu'); yes.a.stats.specialAttack = 1; yes.attack('electroBall');
    expect(yes.dHp).toBe(20 - 3);
    const no = new Scn('pikachu'); no.attack('electroBall');
    expect(no.dHp).toBe(20 - 2);
  });

  test('Iron Tail: a paralyzed target gains a Defense Drain token', () => {
    const yes = new Scn('pikachu'); yes.d.addStatusEffect(S.PARALYSIS); yes.attack('ironTail');
    expect(tokens(yes.d, T.DEFENSE_DRAIN)).toBe(1);
    const no = new Scn('pikachu'); no.attack('ironTail');
    expect(no.d.hasToken(T.DEFENSE_DRAIN)).toBe(false);
  });

  test('Nuzzle: Paralyzes the target; if already paralyzed deal 2 damage instead', () => {
    const fresh = new Scn('pikachu'); fresh.attack('nuzzle');
    expect(fresh.d.hasStatusEffect(S.PARALYSIS)).toBe(true);
    expect(fresh.dHp).toBe(20);
    const already = new Scn('pikachu'); already.d.addStatusEffect(S.PARALYSIS); already.attack('nuzzle');
    expect(already.dHp).toBe(20 - 2);
  });

  test('Play Rough: 2 Attack Drain tokens if the target has 2+ Atk stat points (not twice in a row)', () => {
    const yes = new Scn('pikachu'); yes.d.stats.attack = 2; yes.attack('playRough');
    expect(tokens(yes.d, T.ATTACK_DRAIN)).toBe(2);
    const low = new Scn('pikachu'); low.d.stats.attack = 1; low.attack('playRough');
    expect(low.d.hasToken(T.ATTACK_DRAIN)).toBe(false);
    const twice = new Scn('pikachu'); twice.d.stats.attack = 2;
    twice.A.fx.lastAttack = { id: 'playRough', element: 'FAIRY', turn: 0 };
    twice.attack('playRough');
    expect(twice.d.hasToken(T.ATTACK_DRAIN)).toBe(false);
  });

  test('Spark: 3 damage instead if the target has no stat points in Atk', () => {
    const none = new Scn('pikachu'); none.attack('spark');
    expect(none.dHp).toBe(20 - 3);
    const some = new Scn('pikachu'); some.d.stats.attack = 1; some.attack('spark');
    expect(some.dHp).toBe(20 - 2);
  });

  test('Thunderbolt: 2 extra damage if the target isn\'t paralyzed', () => {
    const fresh = new Scn('pikachu'); fresh.attack('thunderbolt');
    expect(fresh.dHp).toBe(20 - 5);
    const para = new Scn('pikachu'); para.d.addStatusEffect(S.PARALYSIS); para.attack('thunderbolt');
    expect(para.dHp).toBe(20 - 3);
  });

  test('Volt Switch: gain an AP Boost token and draw a card', () => {
    const s = new Scn('pikachu'); const hand = s.A.hand.length;
    s.attack('voltSwitch');
    expect(tokens(s.a, T.AP_BOOST)).toBe(1);
    expect(s.A.hand.length).toBe(hand + 1);
  });

  test('Volt Tackle: paralyzed target = 4 damage and 2 recoil; otherwise 2 damage and Paralysis', () => {
    const para = new Scn('pikachu'); para.d.addStatusEffect(S.PARALYSIS); para.attack('voltTackle');
    expect(para.dHp).toBe(20 - 4);
    expect(para.aHp).toBe(20 - 2);
    const fresh = new Scn('pikachu'); fresh.attack('voltTackle');
    expect(fresh.dHp).toBe(20 - 2);
    expect(fresh.aHp).toBe(20);
    expect(fresh.d.hasStatusEffect(S.PARALYSIS)).toBe(true);
  });
});

// ═════════════════════════ Pikachu defense cards ═════════════════════════
describe('Pikachu defense cards', () => {
  test('Charge: used again before any other defense move, +2 Sp Def', () => {
    const s = new Scn('charizard', 'pikachu');
    s.attack(plain(), { def: 'charge' });
    expect(s.d.stats.specialDefense).toBe(0);
    s.fullRound();
    s.attack(plain(), { def: 'charge' });
    expect(s.d.stats.specialDefense).toBe(2);
  });

  test('Charm: the target gains an Attack Drain and a Defense Drain token', () => {
    const s = new Scn('charizard', 'pikachu'); s.attack(plain(), { def: 'charm' });
    expect(tokens(s.a, T.ATTACK_DRAIN)).toBe(1);
    expect(tokens(s.a, T.DEFENSE_DRAIN)).toBe(1);
  });

  test('Electric Terrain: paralyzes you; while paralyzed it costs 5 AP and ignores Paralysis', () => {
    const s = new Scn('charizard', 'pikachu');
    const ap = s.D.ap;
    s.attack(plain(), { def: 'electricTerrain' });
    expect(ap - s.D.ap).toBe(8);
    expect(s.d.hasStatusEffect(S.PARALYSIS)).toBe(true);
    s.fullRound();
    const ap2 = s.D.ap;
    s.attack(plain(), { def: 'electricTerrain' });
    expect(ap2 - s.D.ap).toBe(5);
  });

  test('Light Screen: the attacker\'s Sp Atk stat does not apply', () => {
    const s = new Scn('charizard', 'pikachu'); s.a.stats.specialAttack = 6;
    s.attack(plain({ special: true }), { def: 'lightScreen' });
    expect(s.dHp).toBe(20 - 2);
  });

  test('Thunder Wave: the target must use the same attack move on their next attack', () => {
    const s = new Scn('charizard', 'pikachu');
    const first = s.mat(s.A, plain({ id: 'first' }));
    s.mat(s.A, plain({ id: 'second' }));
    s.attack(first, { def: 'thunderWave' });
    expect(s.A.fx.nextTurn.forcedMove).toBe('first');
    s.fullRound();
    s.game.state.phase = 'ATTACK';
    expect(() => s.game.dispatch({ actionType: 'ATTACK', moveId: 'second' }, 0)).toThrow(/must attack with/);
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'first' }, 0);
    expect(s.game.phase).toBe('DEFENSE');
  });

  test('Wild Charge: used again before any other defense move, it defends 1 less', () => {
    const s = new Scn('charizard', 'pikachu');
    s.attack(plain({ dmg: 10 }), { def: 'wildCharge' });
    expect(s.dHp).toBe(20 - 7);
    s.fullRound(); s.d.hp = 20;
    s.attack(plain({ dmg: 10 }), { def: 'wildCharge' });
    expect(s.dHp).toBe(20 - 8);
  });
});

// ═════════════════════════ Umbreon attacks ═════════════════════════
describe('Umbreon attack cards', () => {
  test('Bite: the target receives an AP Drain token', () => {
    const s = new Scn('umbreon', 'charizard'); s.attack('bite');
    expect(tokens(s.d, T.AP_DRAIN)).toBe(1);
  });

  test('Crunch: the target receives a Defense Drain token', () => {
    const s = new Scn('umbreon', 'charizard'); s.attack('crunch');
    expect(tokens(s.d, T.DEFENSE_DRAIN)).toBe(1);
  });

  test('Foul Play: the target\'s Def and Sp Def stats are swapped when defending', () => {
    const s = new Scn('umbreon', 'charizard'); s.d.stats.defense = 6; s.attack('foulPlay');
    expect(s.dHp).toBe(20 - 2);   // the 6 Defense now counts as Sp Def, which a physical attack ignores
    const other = new Scn('umbreon', 'charizard'); other.d.stats.specialDefense = 6; other.attack('foulPlay');
    expect(other.dHp).toBe(20);   // the 6 Sp Def now counts as Def: 2 damage - 4
  });

  test('Giga Impact: 4+ damage gives a Defense Boost token but you cannot attack next turn', () => {
    const s = new Scn('umbreon', 'charizard'); s.attack('gigaImpact');
    expect(s.dHp).toBe(20 - 5);
    expect(tokens(s.a, T.DEFENSE_BOOST)).toBe(1);
    s.fullRound();
    s.mat(s.A, plain({ id: 'hit' }));
    s.game.state.phase = 'ATTACK';
    expect(() => s.game.dispatch({ actionType: 'ATTACK', moveId: 'hit' }, 0)).toThrow(/cannot attack this turn/);
    s.fullRound();
    s.game.state.phase = 'ATTACK';
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'hit' }, 0);   // the turn after is fine
  });

  test('Giga Impact: fully blocked, there is no Defense Boost token and no rest turn', () => {
    const s = new Scn('umbreon', 'charizard');
    s.attack('gigaImpact', { def: new Card({ id: 'wall', name: 'Wall', type: 'DEFENSE_MOVE', subType: 'DEFENSE', element: 'NORMAL', apCost: 1, baseBlock: 5 }) });
    expect(s.dHp).toBe(20);
    expect(s.a.hasToken(T.DEFENSE_BOOST)).toBe(false);
    expect(s.A.fx.nextTurn.noAttack).toBeUndefined();
  });

  test('Hyper Voice: the user gains an AP and an EP Drain token', () => {
    const s = new Scn('umbreon', 'charizard'); s.attack('hyperVoice');
    expect(tokens(s.a, T.AP_DRAIN)).toBe(1);
    expect(tokens(s.a, T.EP_DRAIN)).toBe(1);
  });

  test('Knock Off: 3 damage unless the target pays 3 AP (then 1 damage)', () => {
    const no = new Scn('umbreon', 'charizard'); no.attack('knockOff');
    expect(no.dHp).toBe(20 - 3);
    const pay = new Scn('umbreon', 'charizard');
    const aAp = pay.A.ap, dAp = pay.D.ap;
    pay.attack('knockOff', { dOpt: { payKnockOff: true } });
    expect(pay.dHp).toBe(20 - 1);
    expect(pay.D.ap).toBe(dAp - 3);
    expect(pay.A.ap).toBe(aAp - 4 + 3);   // Knock Off costs 4 AP, then 3 AP arrive
  });

  test('Knock Off: the target is only asked when it can afford the 3 AP', () => {
    const s = new Scn('umbreon', 'charizard');
    s.mat(s.A, 'knockOff'); s.D.ap = 2;
    s.game.state.phase = 'ATTACK';
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'knockOff' }, 0);
    expect(s.game.questions({ actionType: 'NO_DEFENSE' }, 1).map(q => q.key)).not.toContain('payKnockOff');
    expect(() => s.game.dispatch({ actionType: 'NO_DEFENSE', options: { payKnockOff: true } }, 1)).toThrow();
  });

  test('Razor Wind: used again before any other attack move, apply Bleed', () => {
    const yes = new Scn('umbreon', 'charizard');
    yes.A.fx.lastAttack = { id: 'razorWind', element: 'DARK', turn: 0 };
    yes.attack('razorWind');
    expect(yes.d.hasStatusEffect(S.BLEED)).toBe(true);
    const no = new Scn('umbreon', 'charizard'); no.attack('razorWind');
    expect(no.d.hasStatusEffect(S.BLEED)).toBe(false);
  });

  test('Snarl: the target cannot use their Sp Atk bonus on their next attack phase (not twice in a row)', () => {
    const s = new Scn('umbreon', 'charizard'); s.attack('snarl');
    expect(s.D.fx.nextTurn.noSpAtkBonus).toBe(true);
    s.endTurn();   // D's turn: the bonus is off
    s.d.stats.specialAttack = 6;
    s.A.mat.defenseMoves.length = 0;
    s.D.mat.attackMoves.push(plain({ special: true, id: 'sp' }));
    s.game.state.phase = 'ATTACK';
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'sp' }, 1);
    s.game.dispatch({ actionType: 'NO_DEFENSE' }, 0);
    expect(s.aHp).toBe(20 - 4);   // no +4 from the Sp Atk stat
    const twice = new Scn('umbreon', 'charizard');
    twice.A.fx.lastAttack = { id: 'snarl', element: 'DARK', turn: 0 };
    twice.attack('snarl');
    expect(twice.D.fx.nextTurn.noSpAtkBonus).toBeUndefined();
  });

  test('Throat Chop: costs 2 less AP if you received more than 2 damage on your last defense', () => {
    const yes = new Scn('umbreon', 'charizard'); yes.A.fx.lastDamageTaken = 3;
    const ap = yes.A.ap; yes.attack('throatChop');
    expect(ap - yes.A.ap).toBe(3);
    const no = new Scn('umbreon', 'charizard'); no.A.fx.lastDamageTaken = 2;
    const ap2 = no.A.ap; no.attack('throatChop');
    expect(ap2 - no.A.ap).toBe(5);
  });

  test('Toxic: apply Poison to the target', () => {
    const s = new Scn('umbreon', 'charizard'); s.attack('toxic');
    expect(s.d.hasStatusEffect(S.POISON)).toBe(true);
  });
});

// ═════════════════════════ Umbreon defense cards ═════════════════════════
describe('Umbreon defense cards', () => {
  test('Calm Mind: you gain 2 Attack Boost tokens', () => {
    const s = new Scn('charizard', 'umbreon'); s.attack(plain(), { def: 'calmMind' });
    expect(tokens(s.d, T.ATTACK_BOOST)).toBe(2);
  });

  test('Hypnosis: the target gains Sleep', () => {
    const s = new Scn('charizard', 'umbreon'); s.attack(plain(), { def: 'hypnosis' });
    expect(s.a.hasStatusEffect(S.SLEEP)).toBe(true);
  });

  test('Moonlight: heal 2 HP if the target\'s attack cost more than 5 AP', () => {
    const yes = new Scn('charizard', 'umbreon'); yes.d.hp = 10;
    yes.attack(plain({ ap: 6 }), { def: 'moonlight' });
    expect(yes.dHp).toBe(10 - 3 + 2);
    const no = new Scn('charizard', 'umbreon'); no.d.hp = 10;
    no.attack(plain({ ap: 5 }), { def: 'moonlight' });
    expect(no.dHp).toBe(10 - 3);
  });

  test('Spite: the target\'s next attack or defense costs 2 extra AP', () => {
    const s = new Scn('charizard', 'umbreon'); s.attack(plain(), { def: 'spite' });
    expect(s.A.fx.spite).toBe(2);
    s.fullRound();
    const ap = s.A.ap;
    s.attack(plain());
    expect(ap - s.A.ap).toBe(3 + 2);
    expect(s.A.fx.spite).toBe(0);
  });

  test('Taunt (Umbreon): ignore your status effects during your next upkeep', () => {
    const s = new Scn('charizard', 'umbreon');
    s.d.addStatusEffect(S.BURN); s.d.addStatusEffect(S.POISON);
    s.attack(plain(), { def: 'umbreonTaunt' });
    s.d.hp = 10;
    s.endTurn();            // D's upkeep: no Burn / Poison damage
    expect(s.dHp).toBe(10);
    s.refill();
    s.endTurn(); s.endTurn();   // the following upkeep burns again
    expect(s.dHp).toBeLessThan(10);
  });

  test('Torment: heal 2 HP with 3+ Sp Def stat points (not twice in a row)', () => {
    const yes = new Scn('charizard', 'umbreon'); yes.d.stats.specialDefense = 3; yes.d.hp = 10;
    yes.attack(plain(), { def: 'torment' });
    expect(yes.dHp).toBe(10 - (4 - 3) + 2);
    const low = new Scn('charizard', 'umbreon'); low.d.stats.specialDefense = 2; low.d.hp = 10;
    low.attack(plain(), { def: 'torment' });
    expect(low.dHp).toBe(10 - 1);   // no heal: the Sp Def stat is below 3
    const twice = new Scn('charizard', 'umbreon'); twice.d.stats.specialDefense = 3; twice.d.hp = 10;
    twice.D.fx.lastDefense = { id: 'torment', element: 'DARK' };
    twice.attack(plain(), { def: 'torment' });
    expect(twice.dHp).toBeLessThan(10);
  });
});

// ═════════════════════════ General cards ═════════════════════════
describe('General attack cards', () => {
  test('Headbutt: for 3 more AP the target cannot attack next turn unless they pay 3 AP', () => {
    const s = new Scn('charizard', 'gengar');
    const hb = s.mat(s.A, 'headbutt');
    const ap = s.A.ap;
    s.attack(hb, { aOpt: { headbutt: true } });
    expect(ap - s.A.ap).toBe(hb.apCost + 3);
    expect(s.D.fx.nextTurn.headbutt).toEqual({ to: 'p1', amount: 3 });
    s.endTurn();   // D's turn
    s.D.mat.attackMoves.push(plain({ id: 'hit' }));
    s.game.state.phase = 'ATTACK';
    expect(() => s.game.dispatch({ actionType: 'ATTACK', moveId: 'hit' }, 1)).toThrow(/Headbutt/);
    const q = s.game.questions({ actionType: 'ATTACK', moveId: 'hit' }, 1);
    expect(q[0]).toMatchObject({ key: 'payHeadbutt', required: true });
    const dAp = s.D.ap, aAp = s.A.ap;
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'hit', options: { payHeadbutt: true } }, 1);
    s.game.dispatch({ actionType: 'NO_DEFENSE' }, 0);   // the AP is paid when the attack resolves
    expect(s.D.ap).toBe(dAp - 3 - 3);
    expect(s.A.ap).toBe(aAp + 3);
  });

  test('Headbutt: without the extra AP nothing happens to the target', () => {
    const s = new Scn('charizard', 'gengar'); s.attack('headbutt');
    expect(s.D.fx.nextTurn.headbutt).toBeUndefined();
    expect(s.dHp).toBe(20 - 3);
  });

  test('Hyper Beam: 5+ total damage means you cannot attack next turn', () => {
    const s = new Scn(); s.attack('hyperBeam');
    expect(s.dHp).toBe(20 - 5);
    expect(s.A.fx.nextTurn.noAttack).toBe(true);
    const blocked = new Scn();
    blocked.attack('hyperBeam', { def: new Card({ id: 'wall', name: 'Wall', type: 'DEFENSE_MOVE', subType: 'DEFENSE', element: 'NORMAL', apCost: 1, baseBlock: 2 }) });
    expect(blocked.A.fx.nextTurn.noAttack).toBeUndefined();
  });

  test('Psycho Shift: moves one of your status effects to the target (not twice in a row)', () => {
    const s = new Scn(); s.a.addStatusEffect(S.BURN);
    s.attack('psychoShift');
    expect(s.a.hasStatusEffect(S.BURN)).toBe(false);
    expect(s.d.hasStatusEffect(S.BURN)).toBe(true);
    const pick = new Scn(); pick.a.addStatusEffect(S.BURN); pick.a.addStatusEffect(S.SLEEP);
    pick.mat(pick.A, 'psychoShift');
    const q = pick.game.questions({ actionType: 'ATTACK', moveId: 'psychoShift' }, 0);
    expect(q[0]).toMatchObject({ key: 'psychoShift', required: true });
    pick.attack('psychoShift', { aOpt: { psychoShift: S.SLEEP } });
    expect(pick.d.hasStatusEffect(S.SLEEP)).toBe(true);
    expect(pick.a.hasStatusEffect(S.SLEEP)).toBe(false);
    expect(pick.a.hasStatusEffect(S.BURN)).toBe(true);
    const twice = new Scn(); twice.a.addStatusEffect(S.BURN);
    twice.A.fx.lastAttack = { id: 'psychoShift', element: 'PSYCHIC', turn: 0 };
    twice.attack('psychoShift');
    expect(twice.a.hasStatusEffect(S.BURN)).toBe(true);
  });

  test('Quick Attack: always deals at least 1 damage', () => {
    const s = new Scn();
    s.attack('quickAttack', { def: new Card({ id: 'wall', name: 'Wall', type: 'DEFENSE_MOVE', subType: 'DEFENSE', element: 'NORMAL', apCost: 1, baseBlock: 5 }) });
    expect(s.dHp).toBe(19);
  });

  test('Round: used again next turn deals 1 extra damage each time, up to 5 total', () => {
    const s = new Scn();
    const dmg = [];
    for (let i = 0; i < 5; i++) {
      s.d.hp = 20;
      s.attack('round');
      dmg.push(20 - s.dHp);
      s.fullRound();
    }
    expect(dmg).toEqual([2, 3, 4, 5, 5]);
  });

  test('Round: skipping a turn resets the streak', () => {
    const s = new Scn();
    s.attack('round'); s.fullRound();
    s.attack('round'); s.fullRound();
    s.fullRound();   // no attack this turn
    s.d.hp = 20;
    s.attack('round');
    expect(20 - s.dHp).toBe(2);
  });

  test('Scratch: apply Bleed if this attack deals more than 1 damage', () => {
    const yes = new Scn(); yes.attack('scratch');
    expect(yes.d.hasStatusEffect(S.BLEED)).toBe(true);
    const no = new Scn();
    no.attack('scratch', { def: 'growl' });   // blocks 1 of the 2 damage
    expect(no.dHp).toBe(19);
    expect(no.d.hasStatusEffect(S.BLEED)).toBe(false);
  });

  test('Sonic Boom: Confusion if your previously used attack was Normal type', () => {
    const yes = new Scn(); yes.A.fx.lastAttack = { id: 'x', element: 'NORMAL', turn: 0 }; yes.attack('sonicBoom');
    expect(yes.d.hasStatusEffect(S.CONFUSION)).toBe(true);
    const no = new Scn(); no.A.fx.lastAttack = { id: 'x', element: 'FIRE', turn: 0 }; no.attack('sonicBoom');
    expect(no.d.hasStatusEffect(S.CONFUSION)).toBe(false);
  });

  test('Spit Up: +2 damage if you have at least 1 status effect', () => {
    const yes = new Scn(); yes.a.addStatusEffect(S.SLEEP); yes.attack('spitUp');
    expect(yes.dHp).toBe(20 - 3);
    const no = new Scn(); no.attack('spitUp');
    expect(no.dHp).toBe(20 - 1);
  });

  test('Swift: ignores the target\'s Sp Def stat', () => {
    const s = new Scn(); s.d.stats.specialDefense = 6; s.attack('swift');
    expect(s.dHp).toBe(20 - 3);
  });

  test('Tackle: gain an EP Boost token if it does extra damage with your Atk stat', () => {
    const yes = new Scn(); yes.a.stats.attack = 2; yes.attack('tackle');
    expect(tokens(yes.a, T.EP_BOOST)).toBe(1);
    const no = new Scn(); no.attack('tackle');
    expect(no.a.hasToken(T.EP_BOOST)).toBe(false);
  });

  test('Take Down: the user always takes 2 recoil damage', () => {
    const s = new Scn(); s.attack('takeDown');
    expect(s.dHp).toBe(20 - 4);
    expect(s.aHp).toBe(20 - 2);
  });
});

describe('General defense cards', () => {
  test('Copy Cat: uses the defense card the attacker last used (block, AP and effect) for 1 extra AP', () => {
    const s = new Scn();
    s.a.lastDefenseCard = card('growl');
    const ap = s.D.ap;
    s.attack(plain(), { def: 'copyCat' });
    expect(ap - s.D.ap).toBe(3 + 1);
    expect(s.dHp).toBe(20 - (4 - 1));
    expect(tokens(s.a, T.ATTACK_DRAIN)).toBe(1);   // Growl's effect
  });

  test('Defense Curl: you receive 2 Defense Boost tokens', () => {
    const s = new Scn(); s.attack(plain(), { def: 'defenseCurl' });
    expect(tokens(s.d, T.DEFENSE_BOOST)).toBe(2);
  });

  test('Double Team: the target receives an AP Drain token', () => {
    const s = new Scn(); s.attack(plain(), { def: 'doubleTeam' });
    expect(tokens(s.a, T.AP_DRAIN)).toBe(1);
  });

  test('Growl / Leer / Scary Face: the target receives an Attack / Defense / EP Drain token', () => {
    const g = new Scn(); g.attack(plain(), { def: 'growl' });
    expect(tokens(g.a, T.ATTACK_DRAIN)).toBe(1);
    const l = new Scn(); l.attack(plain(), { def: 'leer' });
    expect(tokens(l.a, T.DEFENSE_DRAIN)).toBe(1);
    const sf = new Scn(); sf.attack(plain(), { def: 'scaryFace' });
    expect(tokens(sf.a, T.EP_DRAIN)).toBe(1);
  });

  test('Refresh: cures any 1 status effect (you choose when there are several; not twice in a row)', () => {
    const one = new Scn(); one.d.addStatusEffect(S.BURN);
    one.attack(plain(), { def: 'refresh' });
    expect(one.d.hasStatusEffect(S.BURN)).toBe(false);
    const two = new Scn(); two.d.addStatusEffect(S.BURN); two.d.addStatusEffect(S.SLEEP);
    two.mat(two.D, 'refresh');
    two.game.state.phase = 'ATTACK';
    two.mat(two.A, plain());
    two.game.dispatch({ actionType: 'ATTACK', moveId: 'plain' }, 0);
    const q = two.game.questions({ actionType: 'DEFEND', moveId: 'refresh' }, 1);
    expect(q[0]).toMatchObject({ key: 'cure', required: true });
    expect(() => two.game.dispatch({ actionType: 'DEFEND', moveId: 'refresh' }, 1)).toThrow(/Choose/);
    two.game.dispatch({ actionType: 'DEFEND', moveId: 'refresh', options: { cure: S.SLEEP } }, 1);
    expect(two.d.hasStatusEffect(S.SLEEP)).toBe(false);
    expect(two.d.hasStatusEffect(S.BURN)).toBe(true);
    const twice = new Scn(); twice.d.addStatusEffect(S.BURN);
    twice.D.fx.lastDefense = { id: 'refresh', element: 'NORMAL' };
    twice.attack(plain(), { def: 'refresh' });
    expect(twice.d.hasStatusEffect(S.BURN)).toBe(true);
  });
});

// ═════════════════════════ Items ═════════════════════════
describe('Item cards', () => {
  const useItem = (s, id, options) => {
    const c = card(id);
    s.A.hand.push(c);
    s.game.state.phase = 'MAIN'; s.game.state.activePlayerIndex = 0;
    s.A.itemsUsedThisTurn = 0;
    s.game.dispatch({ actionType: 'USE_ITEM', moveId: c.id, options }, 0);
    return c;
  };

  test('Air Balloon: gives you the type advantage with the attack you use this turn', () => {
    const s = new Scn(); useItem(s, 'airBalloon');
    expect(s.A.fx.airBalloon).toBe(true);
    s.attack(plain({ dmg: 2 }));
    expect(s.dHp).toBe(20 - 4);
    expect(s.A.fx.airBalloon).toBe(false);
  });

  test('Air Balloon: wears off at the end of the turn if you do not attack', () => {
    const s = new Scn(); useItem(s, 'airBalloon');
    s.endTurn();
    expect(s.A.fx.airBalloon).toBe(false);
  });

  test('Repeat Ball: the next defense is 2 less AP if it matches the previously used move\'s type', () => {
    const s = new Scn();
    s.D.fx.lastMove = { id: 'x', element: 'NORMAL' };
    const c = card('repeatBall'); s.D.hand.push(c);
    s.game.state.phase = 'MAIN'; s.game.state.activePlayerIndex = 1;
    s.game.dispatch({ actionType: 'USE_ITEM', moveId: c.id }, 1);
    expect(s.D.fx.repeatBall).toBe(true);
    const ap = s.D.ap;
    s.attack(plain(), { def: 'defenseCurl' });   // Normal type, 6 AP
    expect(ap - s.D.ap).toBe(4);
    expect(s.D.fx.repeatBall).toBe(false);
  });

  test('Repeat Ball: no discount when the type is different', () => {
    const s = new Scn();
    s.D.fx.lastMove = { id: 'x', element: 'FIRE' };
    s.D.fx.repeatBall = true;
    const ap = s.D.ap;
    s.attack(plain(), { def: 'defenseCurl' });
    expect(ap - s.D.ap).toBe(6);
  });

  test('Binding Band: Bleed and Poison you apply deal +1 damage when they take effect', () => {
    const s = new Scn('gengar', 'charizard');
    useItem(s, 'bindingBand');
    s.attack('toxic');   // Poison applied by A, who holds Binding Band
    expect(s.d.hasStatusEffect(S.POISON)).toBe(true);
    s.d.hp = 20;
    s.endTurn();
    expect(s.dHp).toBe(20 - 2);
    const bleed = new Scn('gengar', 'charizard');
    useItem(bleed, 'bindingBand');
    bleed.attack('scratch');
    bleed.d.hp = 20;
    bleed.endTurn();
    expect(bleed.dHp).toBe(20 - 2);   // 1 Bleed stack + 1
  });

  test('Binding Band: no bonus for statuses you did not apply, or without the band', () => {
    const none = new Scn('gengar', 'charizard'); none.attack('toxic');
    none.d.hp = 20; none.endTurn();
    expect(none.dHp).toBe(19);
    const mine = new Scn('gengar', 'charizard');
    useItem(mine, 'bindingBand');
    mine.d.addStatusEffect(S.POISON, 'p2');   // the defender's own Poison (applied by itself)
    mine.d.hp = 20; mine.endTurn();
    expect(mine.dHp).toBe(19);
  });

  test('Rocky Helmet: asked when defending; pay 1 AP to deal 1 damage to the attacker', () => {
    const s = new Scn();
    const c = card('rockyHelmet'); s.D.hand.push(c);
    s.game.state.phase = 'MAIN'; s.game.state.activePlayerIndex = 1;
    s.game.dispatch({ actionType: 'USE_ITEM', moveId: c.id }, 1);
    expect(s.D.heldItem.card.id).toBe('rockyHelmet');
    s.mat(s.D, 'growl');
    s.mat(s.A, plain());
    s.game.state.phase = 'ATTACK'; s.game.state.activePlayerIndex = 0;
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'plain' }, 0);
    const q = s.game.questions({ actionType: 'DEFEND', moveId: 'growl' }, 1);
    expect(q[0]).toMatchObject({ key: 'rockyHelmet', kind: 'confirm', cost: { ap: 1, ep: 0 } });
    const ap = s.D.ap;
    s.game.dispatch({ actionType: 'DEFEND', moveId: 'growl', options: { rockyHelmet: true } }, 1);
    expect(s.aHp).toBe(19);
    expect(s.D.ap).toBe(ap - 3 - 1);   // Growl costs 3, Rocky Helmet 1
  });

  test('Rocky Helmet: optional, also with no defense card, and needs the AP', () => {
    const s = new Scn();
    s.D.equipHeldItem(card('rockyHelmet'));
    s.mat(s.A, plain());
    s.game.state.phase = 'ATTACK';
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'plain' }, 0);
    expect(s.game.questions({ actionType: 'NO_DEFENSE' }, 1).map(q => q.key)).toContain('rockyHelmet');
    s.game.dispatch({ actionType: 'NO_DEFENSE', options: { rockyHelmet: true } }, 1);
    expect(s.aHp).toBe(19);

    const broke = new Scn();
    broke.D.equipHeldItem(card('rockyHelmet')); broke.D.ap = 0;
    broke.mat(broke.A, plain());
    broke.game.state.phase = 'ATTACK';
    broke.game.dispatch({ actionType: 'ATTACK', moveId: 'plain' }, 0);
    expect(broke.game.questions({ actionType: 'NO_DEFENSE' }, 1)).toEqual([]);
    expect(() => broke.game.dispatch({ actionType: 'NO_DEFENSE', options: { rockyHelmet: true } }, 1)).toThrow();
  });

  test('Rocky Helmet: refused when it is not held', () => {
    const s = new Scn();
    s.mat(s.A, plain());
    s.game.state.phase = 'ATTACK';
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'plain' }, 0);
    expect(() => s.game.dispatch({ actionType: 'NO_DEFENSE', options: { rockyHelmet: true } }, 1)).toThrow();
    expect(s.game.phase).toBe('DEFENSE');
  });

  test('Scope Lens: used while attacking, with a type advantage deals 2 extra damage (1 EP)', () => {
    const s = new Scn(); s.d.type = 'GRASS';
    const lens = card('scopeLens'); s.A.hand.push(lens);
    const ep = s.A.ep;
    s.mat(s.A, plain({ dmg: 2, element: 'FIRE' }));
    s.game.state.phase = 'ATTACK';
    const q = s.game.questions({ actionType: 'ATTACK', moveId: 'plain' }, 0);
    expect(q[0]).toMatchObject({ key: 'scopeLens', cost: { ep: 1 } });
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'plain', options: { scopeLens: true } }, 0);
    s.game.dispatch({ actionType: 'NO_DEFENSE' }, 1);
    expect(s.dHp).toBe(20 - (2 + 2 + 2));   // 2 + 2 type advantage + 2 Scope Lens
    expect(s.A.ep).toBe(ep - 1 + 1);        // -1 EP for the item, +1 EP for dealing damage
    expect(s.A.hand).not.toContain(lens);
    expect(s.A.discardPile).toContain(lens);
  });

  test('Synchronize: the player who inflicted the status is asked; declining gives them the status too', () => {
    const s = new Scn('gengar', 'umbreon');
    s.attack('toxic');
    expect(s.d.hasStatusEffect(S.POISON)).toBe(true);
    expect(s.a.hasStatusEffect(S.POISON)).toBe(false);          // not yet: the question is waiting
    expect(s.game.decisionMaker()).toBe(0);
    expect(s.game.syncPrompt(0)).toMatchObject({ status: S.POISON, canPay: true, cost: 3 });
    expect(s.game.syncPrompt(1)).toBeNull();
    expect(s.game.getValidActions(0).map(a => a.actionType).sort()).toEqual(['SYNC_DECLINE', 'SYNC_PAY']);
    expect(s.game.getValidActions(1)).toEqual([]);
    expect(() => s.game.dispatch({ actionType: 'END_TURN' }, 0)).toThrow(/Synchronize/);
    s.game.dispatch({ actionType: 'SYNC_DECLINE' }, 0);
    expect(s.a.hasStatusEffect(S.POISON)).toBe(true);
    expect(s.game.syncPrompt(0)).toBeNull();
  });

  test('Synchronize: paying 3 EP avoids the status effect', () => {
    const s = new Scn('gengar', 'umbreon');
    s.attack('toxic');
    const ep = s.A.ep;
    s.game.dispatch({ actionType: 'SYNC_PAY' }, 0);
    expect(s.A.ep).toBe(ep - 3);
    expect(s.a.hasStatusEffect(S.POISON)).toBe(false);
  });

  test('Synchronize: without 3 EP paying is refused', () => {
    const s = new Scn('gengar', 'umbreon');
    s.attack('toxic');
    s.A.ep = 2;
    expect(s.game.syncPrompt(0)).toMatchObject({ canPay: false, ep: 2 });
    expect(s.game.getValidActions(0).map(a => a.actionType)).toEqual(['SYNC_DECLINE']);
    expect(() => s.game.dispatch({ actionType: 'SYNC_PAY' }, 0)).toThrow(/Not enough EP/);
  });

  test('Synchronize: only applies when a status is inflicted ON Umbreon by the other player', () => {
    const o = new Scn('umbreon', 'gengar');
    o.attack(plain(), { def: 'curse' });
    expect(o.game.syncPrompt(0)).toBeNull();
    const h = new Scn('umbreon', 'charizard');
    h.attack('toxic');
    expect(h.game.syncPrompt(0)).toBeNull();
  });

  test('Safety Goggles: immune to Poison and Burn from card effects', () => {
    const s = new Scn('gengar', 'charizard');
    s.D.equipHeldItem(card('safetyGoggles'));
    s.attack('toxic');
    expect(s.d.hasStatusEffect(S.POISON)).toBe(false);
  });

  test('Scope Lens: not offered without a type advantage', () => {
    const s = new Scn(); s.A.hand.push(card('scopeLens'));
    s.mat(s.A, plain());
    expect(s.game.questions({ actionType: 'ATTACK', moveId: 'plain' }, 0)).toEqual([]);
  });

  test('Escape Rope: used when defending, you evade all damage (2 EP)', () => {
    const s = new Scn();
    const rope = card('escapeRope'); s.D.hand.push(rope);
    const ep = s.D.ep;
    s.mat(s.A, plain({ dmg: 8 }));
    s.game.state.phase = 'ATTACK';
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'plain' }, 0);
    expect(s.game.questions({ actionType: 'NO_DEFENSE' }, 1).map(q => q.key)).toContain('escapeRope');
    s.game.dispatch({ actionType: 'NO_DEFENSE', options: { escapeRope: true } }, 1);
    expect(s.dHp).toBe(20);
    expect(s.D.ep).toBe(ep - 2);
    expect(s.D.discardPile).toContain(rope);
  });

  test('Escape Rope and Scope Lens cannot be played from the Main Phase', () => {
    const s = new Scn();
    expect(() => useItem(s, 'escapeRope')).toThrow(/defending/);
    expect(() => useItem(s, 'scopeLens')).toThrow(/attacking/);
  });

  test('HM: search your deck for any attack move and put it in your hand', () => {
    const s = new Scn('charizard');
    const target = s.A.deck.cards.find(c => c.isAttackMove());
    const q = s.game.questions({ actionType: 'USE_ITEM', moveId: 'hm' }, 0);
    expect(q).toEqual([]);   // the card is not in hand yet
    s.A.hand.push(card('hm'));
    const questions = s.game.questions({ actionType: 'USE_ITEM', moveId: 'hm' }, 0);
    expect(questions[0]).toMatchObject({ key: 'pick', required: true });
    expect(questions[0].choices.some(ch => ch.value === target.id)).toBe(true);
    s.game.state.phase = 'MAIN'; s.game.state.activePlayerIndex = 0; s.A.itemsUsedThisTurn = 0;
    const deck = s.A.deck.count;
    expect(() => s.game.dispatch({ actionType: 'USE_ITEM', moveId: 'hm' }, 0)).toThrow(/Choose/);
    s.game.dispatch({ actionType: 'USE_ITEM', moveId: 'hm', options: { pick: target.id } }, 0);
    expect(s.A.hand.some(c => c.id === target.id)).toBe(true);
    expect(s.A.deck.count).toBe(deck - 1);
  });

  test('TM: search your deck for any defense move and put it in your hand', () => {
    const s = new Scn('charizard');
    s.A.hand.push(card('tm'));
    const q = s.game.questions({ actionType: 'USE_ITEM', moveId: 'tm' }, 0)[0];
    const pick = q.choices[0].value;
    expect(s.A.deck.cards.find(c => c.id === pick).isDefenseMove()).toBe(true);
    s.game.state.phase = 'MAIN'; s.game.state.activePlayerIndex = 0; s.A.itemsUsedThisTurn = 0;
    s.game.dispatch({ actionType: 'USE_ITEM', moveId: 'tm', options: { pick } }, 0);
    expect(s.A.hand.some(c => c.id === pick)).toBe(true);
  });

  test('Great Ball: refine 5 cards (look at the top 5, keep 1, the rest go to the bottom)', () => {
    const s = new Scn('charizard');
    s.A.hand.push(card('greatBall'));
    const top = s.A.deck.cards.slice(0, 5);
    const q = s.game.questions({ actionType: 'USE_ITEM', moveId: 'greatBall' }, 0)[0];
    expect(q.choices.map(c => c.label)).toEqual(top.map(c => c.name));
    s.game.state.phase = 'MAIN'; s.game.state.activePlayerIndex = 0; s.A.itemsUsedThisTurn = 0;
    const total = s.A.deck.count;
    s.game.dispatch({ actionType: 'USE_ITEM', moveId: 'greatBall', options: { pick: 2 } }, 0);
    expect(s.A.hand.some(c => c === top[2])).toBe(true);
    expect(s.A.deck.count).toBe(total - 1);
    const bottom = s.A.deck.cards.slice(-4);
    expect(bottom).toEqual([top[0], top[1], top[3], top[4]]);
  });

  test('Poke Ball: return 1 active move from your mat to your hand and draw 1 card', () => {
    const s = new Scn('charizard');
    const back = s.mat(s.A, 'ember');
    s.A.hand.push(card('pokeBall'));
    expect(s.game.questions({ actionType: 'USE_ITEM', moveId: 'pokeBall' }, 0)[0].choices).toEqual([{ value: 'ember', label: back.name, cardId: 'ember' }]);
    s.game.state.phase = 'MAIN'; s.game.state.activePlayerIndex = 0; s.A.itemsUsedThisTurn = 0;
    const deck = s.A.deck.count;
    s.game.dispatch({ actionType: 'USE_ITEM', moveId: 'pokeBall', options: { pick: 'ember' } }, 0);
    expect(s.A.mat.attackMoves).toHaveLength(0);
    expect(s.A.hand).toContain(back);
    expect(s.A.hand.length).toBe(2);   // Ember + 1 drawn card
    expect(s.A.deck.count).toBe(deck - 1);
  });

  test('Poke Ball: refused when there is no move on the mat', () => {
    const s = new Scn('charizard');
    s.A.hand.push(card('pokeBall'));
    s.game.state.phase = 'MAIN'; s.game.state.activePlayerIndex = 0; s.A.itemsUsedThisTurn = 0;
    expect(() => s.game.dispatch({ actionType: 'USE_ITEM', moveId: 'pokeBall' }, 0)).toThrow(/no active move/);
  });

  test('Refine (5 EP): keep 1 of the top 3 cards', () => {
    const s = new Scn('charizard');
    s.game.state.phase = 'MAIN'; s.game.state.activePlayerIndex = 0;
    const top = s.A.deck.cards.slice(0, 3);
    const ep = s.A.ep;
    s.game.dispatch({ actionType: 'REFINE', options: { pick: 1 } }, 0);
    expect(s.A.hand).toContain(top[1]);
    expect(s.A.ep).toBe(ep - 5);
  });
});

// ═════════════════════════ Options & the opponent ═════════════════════════
describe('Optional choices and the opponent AI', () => {
  test('unknown or unaffordable options are rejected and change nothing', () => {
    const s = new Scn();
    s.mat(s.A, plain());
    s.game.state.phase = 'ATTACK';
    expect(() => s.game.dispatch({ actionType: 'ATTACK', moveId: 'plain', options: { rockyHelmet: true } }, 0)).toThrow(/not an option/);
    expect(s.game.phase).toBe('ATTACK');
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'plain', options: { rockyHelmet: false } }, 0);   // "no" is always fine
    expect(s.game.phase).toBe('DEFENSE');
  });

  test('getValidActions lists the answers to optional choices as separate actions', () => {
    const s = new Scn();
    s.D.equipHeldItem(card('rockyHelmet'));
    s.mat(s.D, 'growl');
    s.mat(s.A, plain());
    s.game.state.phase = 'ATTACK';
    s.game.dispatch({ actionType: 'ATTACK', moveId: 'plain' }, 0);
    const valid = s.game.getValidActions(1);
    const defends = valid.filter(a => a.actionType === 'DEFEND');
    expect(defends.some(a => a.options && a.options.rockyHelmet)).toBe(true);
    expect(defends.some(a => !a.options)).toBe(true);
    for (const a of valid) expect(s.game.canDo(a, 1)).toBe(true);
  });

  test('the random opponent can play a whole game full of card effects', async () => {
    const { getOpponentAction } = require('../src/Opponent');
    for (const seed of [1, 2, 3, 4]) {
      const game = Game.create({ cardData, pokemon: ['gengar', 'pikachu'], rng: mulberry32(seed) });
      const rng = mulberry32(seed + 100);
      let guard = 0;
      while (!game.winner && guard++ < 1500) {
        for (const actor of [0, 1]) {
          const acts = game.getValidActions(actor);
          if (!acts.length) continue;
          if (game.phase !== 'SETUP' && game.decisionMaker() !== actor) continue;
          game.dispatch(await getOpponentAction(game, { actor, delayMs: 0, rng }), actor);
          break;
        }
      }
      expect(game.winner).not.toBeNull();
    }
  }, 120000);
});
