/**
 * Tests for the Game session layer (actions, validation, undo, held items) and the mock opponent.
 */

const path = require('path');
const cardData = require(path.join('..', 'public', 'assets', 'cards.json'));
const Game = require('../src/Game');
const { getOpponentAction, chooseRandomAction } = require('../src/Opponent');
const { Phases, Rules, StatusEffects } = require('../src/Constants');
const Card = require('../src/Card');

// small repeatable random generator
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

const newGame = (seed = 1, pokemon = ['charizard', 'gengar']) =>
  Game.create({ cardData, pokemon, rng: mulberry32(seed) });

const totalCards = (p) =>
  p.deck.count + p.hand.length + p.discardPile.length +
  p.mat.attackMoves.length + p.mat.defenseMoves.length + (p.heldItem ? 1 : 0);

/** Finish setup for both players quickly (no placements). */
function startBattle(game) {
  game.dispatch({ actionType: 'SETUP_DONE' }, 0);
  game.dispatch({ actionType: 'SETUP_DONE' }, 1);
}

describe('Game.create', () => {
  test('builds two real 60-card decks and deals 5 cards each in the SETUP phase', () => {
    const game = newGame();
    expect(game.phase).toBe(Phases.SETUP);
    for (const i of [0, 1]) {
      const p = game.player(i);
      expect(p.hand.length).toBe(Rules.STARTING_HAND_SIZE);
      expect(totalCards(p)).toBe(60);
    }
  });

  test('each deck has 20 attack, 12 defense and 28 item cards', () => {
    const game = newGame(7, ['pikachu', 'umbreon']);
    for (const i of [0, 1]) {
      const p = game.player(i);
      const all = [...p.hand, ...p.deck.cards];
      expect(all.filter(c => c.isAttackMove()).length).toBe(20);
      expect(all.filter(c => c.isDefenseMove()).length).toBe(12);
      expect(all.filter(c => c.isItem()).length).toBe(28);
    }
  });

  test('decks use the player\'s own 16 cards', () => {
    const game = newGame(3, ['charizard', 'gengar']);
    const ids = new Set([...game.player(0).hand, ...game.player(0).deck.cards].map(c => c.id));
    for (const id of Object.keys(cardData.charizardsCards)) expect(ids.has(id)).toBe(true);
  });
});

describe('Setup', () => {
  test('a player may place 1 attack and 1 defense move for free, then the game starts when both are ready', () => {
    const game = newGame(11);
    const p = game.player(0);
    const attack = p.hand.find(c => c.isAttackMove());
    const defense = p.hand.find(c => c.isDefenseMove());
    const ep = p.ep;
    if (attack) game.dispatch({ actionType: 'SETUP_PLACE', moveId: attack.id }, 0);
    if (defense) game.dispatch({ actionType: 'SETUP_PLACE', moveId: defense.id }, 0);
    expect(p.ep).toBe(ep);   // free
    game.dispatch({ actionType: 'SETUP_DONE' }, 0);
    expect(game.phase).toBe(Phases.SETUP);
    game.dispatch({ actionType: 'SETUP_DONE' }, 1);
    expect(game.phase).toBe(Phases.MAIN);
    expect(game.decisionMaker()).toBe(0);
  });

  test('only one free attack move and one free defense move', () => {
    const game = newGame(5);
    const attacks = game.player(0).hand.filter(c => c.isAttackMove());
    if (attacks.length >= 2) {
      game.dispatch({ actionType: 'SETUP_PLACE', moveId: attacks[0].id }, 0);
      expect(() => game.dispatch({ actionType: 'SETUP_PLACE', moveId: attacks[1].id }, 0)).toThrow(/already placed/i);
    }
  });
});

describe('Turn rules enforced by the engine', () => {
  test('actions out of turn are rejected', () => {
    const game = newGame();
    startBattle(game);
    expect(game.phase).toBe(Phases.MAIN);
    expect(() => game.dispatch({ actionType: 'END_MAIN' }, 1)).toThrow(/not your turn/i);
  });

  test('Upkeep gives 3 EP, 2 AP and a card when the turn starts', () => {
    const game = newGame();
    startBattle(game);
    const p = game.player(0);
    expect(p.ep).toBe(Rules.STARTING_EP + Rules.UPKEEP_EP_GAIN);
    expect(p.ap).toBe(Rules.STARTING_AP + Rules.UPKEEP_AP_GAIN);
    expect(p.hand.length).toBe(Rules.STARTING_HAND_SIZE + 1);
  });

  test('placing a move costs 2 EP, gives 1 AP and only 1 move per turn', () => {
    const game = newGame(21);
    startBattle(game);
    const p = game.player(0);
    const moves = p.hand.filter(c => c.isAttackMove() || c.isDefenseMove());
    expect(moves.length).toBeGreaterThan(1);
    const ep = p.ep;
    const ap = p.ap;
    game.dispatch({ actionType: 'PLACE_MOVE', moveId: moves[0].id }, 0);
    expect(p.ep).toBe(ep - 2);
    expect(p.ap).toBe(ap + 1);
    expect(() => game.dispatch({ actionType: 'PLACE_MOVE', moveId: moves[1].id }, 0)).toThrow(/1 move per turn/i);
  });

  test('selling a hand card gives 1 EP and 1 AP', () => {
    const game = newGame();
    startBattle(game);
    const p = game.player(0);
    const card = p.hand[0];
    const ep = p.ep;
    const ap = p.ap;
    game.dispatch({ actionType: 'SELL_CARD', moveId: card.id }, 0);
    expect(p.ep).toBe(ep + 1);
    expect(p.ap).toBe(ap + 1);
    expect(p.discardPile).toContain(card);
  });

  test('level up costs 5 EP and 5 AP, banks stat points, and points are spent one at a time', () => {
    const game = newGame();
    startBattle(game);
    const p = game.player(0);
    p.ep = 10; p.ap = 10;
    game.dispatch({ actionType: 'LEVEL_UP' }, 0);
    expect(p.ep).toBe(5);
    expect(p.ap).toBe(5);
    expect(p.pokemon.level).toBe(1);
    expect(p.pokemon.statPoints).toBe(2);
    game.dispatch({ actionType: 'ALLOCATE_STAT', target: 'attack' }, 0);
    expect(p.pokemon.stats.attack).toBe(1);
    expect(p.pokemon.statPoints).toBe(1);
    game.dispatch({ actionType: 'ALLOCATE_STAT', target: 'attack' }, 0);
    expect(() => game.dispatch({ actionType: 'ALLOCATE_STAT', target: 'attack' }, 0)).toThrow(/no stat points/i);
  });

  test('phases go MAIN -> ATTACK -> TURN_END -> next player', () => {
    const game = newGame();
    startBattle(game);
    game.dispatch({ actionType: 'END_MAIN' }, 0);
    expect(game.phase).toBe(Phases.ATTACK);
    game.dispatch({ actionType: 'SKIP_ATTACK' }, 0);
    expect(game.phase).toBe(Phases.TURN_END);
    game.player(0).hand.splice(5);          // already at 6 cards; end turn needs <= 5
    game.dispatch({ actionType: 'END_TURN' }, 0);
    expect(game.phase).toBe(Phases.MAIN);
    expect(game.decisionMaker()).toBe(1);
  });

  test('ending the turn with more than 5 cards is refused', () => {
    const game = newGame();
    startBattle(game);
    game.dispatch({ actionType: 'END_MAIN' }, 0);
    game.dispatch({ actionType: 'SKIP_ATTACK' }, 0);
    expect(game.player(0).hand.length).toBe(6);
    expect(() => game.dispatch({ actionType: 'END_TURN' }, 0)).toThrow(/discard/i);
    game.dispatch({ actionType: 'DISCARD_CARD', moveId: game.player(0).hand[0].id }, 0);
    game.dispatch({ actionType: 'END_TURN' }, 0);
    expect(game.decisionMaker()).toBe(1);
  });
});

describe('Attack and defense through the engine', () => {
  function readyForAttack() {
    const game = newGame(2);
    startBattle(game);
    const atk = new Card({ id: 'a1', name: 'Test Strike', type: 'ATTACK_MOVE', subType: 'ATTACK', element: 'NORMAL', baseDamage: 4, apCost: 1 });
    const def = new Card({ id: 'd1', name: 'Test Wall', type: 'DEFENSE_MOVE', subType: 'DEFENSE', element: 'NORMAL', baseBlock: 2, apCost: 1 });
    game.player(0).mat.attackMoves.push(atk);
    game.player(1).mat.defenseMoves.push(def);
    game.dispatch({ actionType: 'END_MAIN' }, 0);
    return { game, atk, def };
  }

  test('an attack waits for the defender, who answers with a defense or none', () => {
    const { game, atk, def } = readyForAttack();
    game.dispatch({ actionType: 'ATTACK', moveId: atk.id, target: 'opponent' }, 0);
    expect(game.phase).toBe(Phases.DEFENSE);
    expect(game.decisionMaker()).toBe(1);
    const hp = game.player(1).pokemon.hp;
    game.dispatch({ actionType: 'DEFEND', moveId: def.id }, 1);
    expect(game.phase).toBe(Phases.TURN_END);
    expect(game.player(1).pokemon.hp).toBe(hp - 2);   // 4 damage - 2 blocked
  });

  test('defending with no card takes the full damage', () => {
    const { game, atk } = readyForAttack();
    game.dispatch({ actionType: 'ATTACK', moveId: atk.id }, 0);
    const hp = game.player(1).pokemon.hp;
    game.dispatch({ actionType: 'NO_DEFENSE' }, 1);
    expect(game.player(1).pokemon.hp).toBe(hp - 4);
  });

  test('the attacker cannot answer their own attack and only one attack is allowed', () => {
    const { game, atk } = readyForAttack();
    game.dispatch({ actionType: 'ATTACK', moveId: atk.id }, 0);
    expect(() => game.dispatch({ actionType: 'NO_DEFENSE' }, 0)).toThrow();
    game.dispatch({ actionType: 'NO_DEFENSE' }, 1);
    expect(() => game.dispatch({ actionType: 'ATTACK', moveId: atk.id }, 0)).toThrow();
  });

  test('a winning attack ends the game', () => {
    const { game, atk } = readyForAttack();
    game.player(1).pokemon.hp = 3;
    game.dispatch({ actionType: 'ATTACK', moveId: atk.id }, 0);
    game.dispatch({ actionType: 'NO_DEFENSE' }, 1);
    expect(game.winner).toBe(game.player(0));
    expect(game.phase).toBe(Phases.GAME_OVER);
    expect(game.decisionMaker()).toBeNull();
    expect(game.getValidActions(0)).toEqual([]);
  });
});

describe('Undo', () => {
  test('undoes placing a card and restores EP, AP and the hand', () => {
    const game = newGame(21);
    startBattle(game);
    const p = game.player(0);
    const move = p.hand.find(c => c.isAttackMove() || c.isDefenseMove());
    const { ep, ap } = p;
    const handSize = p.hand.length;
    game.dispatch({ actionType: 'PLACE_MOVE', moveId: move.id }, 0);
    expect(game.undoLabel).toMatch(/Placed/);
    expect(game.undo()).toBe(true);
    const after = game.player(0);   // undo swaps in the saved state
    expect(after.ep).toBe(ep);
    expect(after.ap).toBe(ap);
    expect(after.hand.length).toBe(handSize);
    expect(after.mat.attackMoves.length + after.mat.defenseMoves.length).toBe(0);
    expect(game.canUndo()).toBe(false);
  });

  test('changing phase closes the undo window', () => {
    const game = newGame();
    startBattle(game);
    game.dispatch({ actionType: 'SELL_CARD', moveId: game.player(0).hand[0].id }, 0);
    expect(game.canUndo()).toBe(true);
    game.dispatch({ actionType: 'END_MAIN' }, 0);
    expect(game.canUndo()).toBe(false);
  });

  test('drawing an extra card cannot be undone', () => {
    const game = newGame();
    startBattle(game);
    game.player(0).ep = 10;
    game.dispatch({ actionType: 'SELL_CARD', moveId: game.player(0).hand[0].id }, 0);
    game.dispatch({ actionType: 'DRAW_EXTRA' }, 0);
    expect(game.canUndo()).toBe(false);
  });

  test('an illegal action leaves the game untouched', () => {
    const game = newGame();
    startBattle(game);
    const before = game.player(0).hand.length;
    expect(() => game.dispatch({ actionType: 'PLACE_MOVE', moveId: 'nope' }, 0)).toThrow();
    expect(game.player(0).hand.length).toBe(before);
  });
});

describe('Held items', () => {
  function withItem(id) {
    const game = newGame();
    startBattle(game);
    const p = game.player(0);
    const card = Card.fromData(cardData.itemCards[id]);
    p.hand.push(card);
    p.ep = 20;
    return { game, p, card };
  }

  test('a Held item sits in the Held Item slot instead of the discard pile', () => {
    const { game, p, card } = withItem('shellBell');
    game.dispatch({ actionType: 'USE_ITEM', moveId: card.id }, 0);
    expect(p.heldItem.card).toBe(card);
    expect(p.discardPile).not.toContain(card);
    expect(p.pokemon.heldItemId).toBe('shellBell');
    expect(p.ep).toBe(20 - card.epCost);
  });

  test('only one Held item at a time, and it can be discarded', () => {
    const { game, p, card } = withItem('shellBell');
    game.dispatch({ actionType: 'USE_ITEM', moveId: card.id }, 0);
    const second = Card.fromData(cardData.itemCards.safetyGoggles);
    p.hand.push(second);
    p.itemsUsedThisTurn = 0;
    expect(() => game.dispatch({ actionType: 'USE_ITEM', moveId: second.id }, 0)).toThrow(/slot is already in use/i);
    game.dispatch({ actionType: 'DISCARD_HELD' }, 0);
    expect(p.heldItem).toBeNull();
    expect(p.discardPile).toContain(card);
  });

  test('Leftovers heals 1 HP each upkeep for 3 upkeeps, then is discarded', () => {
    const { game, p, card } = withItem('leftOvers');
    p.pokemon.hp = 10;
    game.dispatch({ actionType: 'USE_ITEM', moveId: card.id }, 0);
    expect(p.heldItem.remaining).toBe(3);

    const endTurnFor = (who) => {
      game.dispatch({ actionType: 'END_MAIN' }, who);
      game.dispatch({ actionType: 'SKIP_ATTACK' }, who);
      const pl = game.player(who);
      while (pl.hand.length > 5) pl.discardFromHand(pl.hand[0].id);
      game.dispatch({ actionType: 'END_TURN' }, who);
    };
    for (let round = 1; round <= 3; round++) {
      endTurnFor(0);   // your turn ends
      endTurnFor(1);   // opponent's turn ends -> your upkeep
      expect(game.player(0).pokemon.hp).toBe(10 + round);
    }
    expect(game.player(0).heldItem).toBeNull();
    expect(game.player(0).discardPile.some(c => c.id === 'leftOvers')).toBe(true);
  });

  test('Safety Goggles makes you immune to Poison and Burn', () => {
    const { game, p, card } = withItem('safetyGoggles');
    game.dispatch({ actionType: 'USE_ITEM', moveId: card.id }, 0);
    p.pokemon.addStatusEffect(StatusEffects.POISON);
    p.pokemon.addStatusEffect(StatusEffects.BURN);
    p.pokemon.addStatusEffect(StatusEffects.SLEEP);
    expect(p.pokemon.hasStatusEffect(StatusEffects.POISON)).toBe(false);
    expect(p.pokemon.hasStatusEffect(StatusEffects.BURN)).toBe(false);
    expect(p.pokemon.hasStatusEffect(StatusEffects.SLEEP)).toBe(true);
  });

  test('Lagging Tail: attacks cost 1 more AP and deal 1 more damage', () => {
    const { game, p, card } = withItem('laggingTail');
    game.dispatch({ actionType: 'USE_ITEM', moveId: card.id }, 0);
    const atk = new Card({ id: 'a1', name: 'Strike', type: 'ATTACK_MOVE', subType: 'ATTACK', element: 'NORMAL', baseDamage: 4, apCost: 1 });
    p.mat.attackMoves.push(atk);
    expect(game.cardInfo(atk, 0).cost.cost).toBe(2);
    expect(game.cardInfo(atk, 0).total).toBe(5);
    game.dispatch({ actionType: 'END_MAIN' }, 0);
    const ap = p.ap;
    const hp = game.player(1).pokemon.hp;
    game.dispatch({ actionType: 'ATTACK', moveId: atk.id }, 0);
    game.dispatch({ actionType: 'NO_DEFENSE' }, 1);
    expect(game.player(0).ap).toBe(ap - 2);
    expect(game.player(1).pokemon.hp).toBe(hp - 5);
  });

  test('Focus Sash leaves you on 1 HP once, then is discarded', () => {
    const { game, p, card } = withItem('focusSash');
    // Focus Sash is used by the player being hit; give it to the opponent directly
    const opp = game.player(1);
    opp.equipHeldItem(card, null);
    p.hand = p.hand.filter(c => c !== card);
    const atk = new Card({ id: 'big', name: 'Big Hit', type: 'ATTACK_MOVE', subType: 'ATTACK', element: 'NORMAL', baseDamage: 15, apCost: 1 });
    p.mat.attackMoves.push(atk);
    opp.pokemon.hp = 10;   // a 15 damage hit would be lethal
    game.dispatch({ actionType: 'END_MAIN' }, 0);
    game.dispatch({ actionType: 'ATTACK', moveId: atk.id }, 0);
    game.dispatch({ actionType: 'NO_DEFENSE' }, 1);
    expect(opp.pokemon.hp).toBe(1);
    expect(game.winner).toBeNull();
    expect(opp.heldItem).toBeNull();
  });
});

describe('Items', () => {
  test('items that cannot do anything useful are refused instead of wasted', () => {
    const game = newGame();
    startBattle(game);
    const p = game.player(0);
    p.ep = 20;
    const potion = Card.fromData(cardData.itemCards.potion);
    p.hand.push(potion);
    p.pokemon.hp = 20;
    game.dispatch({ actionType: 'USE_ITEM', moveId: potion.id }, 0);
    expect(p.pokemon.hp).toBe(23);
    expect(p.ep).toBe(20 - potion.epCost);
    const scope = Card.fromData(cardData.itemCards.scopeLens);
    p.hand.push(scope);
    p.itemsUsedThisTurn = 0;
    expect(() => game.dispatch({ actionType: 'USE_ITEM', moveId: scope.id }, 0)).toThrow(/while attacking/i);
  });

  test('only 1 item per turn and EP must cover the cost', () => {
    const game = newGame();
    startBattle(game);
    const p = game.player(0);
    const a = Card.fromData(cardData.itemCards.ether);
    const b = Card.fromData(cardData.itemCards.elixer);
    p.hand.push(a, b);
    p.ep = 0;
    game.dispatch({ actionType: 'USE_ITEM', moveId: a.id }, 0);   // Ether costs 0 EP
    expect(() => game.dispatch({ actionType: 'USE_ITEM', moveId: b.id }, 0)).toThrow(/1 item/i);
  });

  test('Rare Candy makes the next level up cost 3 EP and 3 AP', () => {
    const game = newGame();
    startBattle(game);
    const p = game.player(0);
    const candy = Card.fromData(cardData.itemCards.rareCandy);
    p.hand.push(candy);
    p.ep = 6; p.ap = 6;
    game.dispatch({ actionType: 'USE_ITEM', moveId: candy.id }, 0);
    expect(game.levelUpStatus(0).cost).toEqual({ ep: 3, ap: 3 });
    game.dispatch({ actionType: 'LEVEL_UP' }, 0);
    expect(p.ep).toBe(3);
    expect(p.ap).toBe(3);
    expect(p.levelDiscount).toBe(false);
  });
});

describe('Hand, mat and selling rules', () => {
  test('REORDER_HAND puts the card in front of another and leaves the undo window alone', () => {
    const game = newGame();
    startBattle(game);
    const p = game.player(0);
    game.dispatch({ actionType: 'SELL_CARD', moveId: p.hand[0].id }, 0);
    expect(game.canUndo()).toBe(true);
    const ids = p.hand.map(c => c.id);
    const last = ids[ids.length - 1];
    game.dispatch({ actionType: 'REORDER_HAND', moveId: last, target: ids[0] }, 0);
    const after = game.player(0).hand.map(c => c.id);
    expect(after[0]).toBe(last);
    expect(after.slice(1)).toEqual(ids.slice(0, -1));     // everyone else shifted down, nothing lost
    expect(game.canUndo()).toBe(true);
  });

  test('cards on the mat cannot be sold, only discarded', () => {
    const game = newGame(21);
    startBattle(game);
    const p = game.player(0);
    const move = p.hand.find(c => c.isAttackMove() || c.isDefenseMove());
    game.dispatch({ actionType: 'PLACE_MOVE', moveId: move.id }, 0);
    expect(() => game.dispatch({ actionType: 'SELL_CARD', moveId: move.id }, 0)).toThrow(/cannot be sold/i);
    const pre = game.preview({ actionType: 'SELL_CARD', moveId: move.id }, 0);
    expect(pre.ok).toBe(false);
    game.dispatch({ actionType: 'DISCARD_MAT', moveId: move.id }, 0);
    expect(game.player(0).discardPile).toContain(move);
  });

  test('moving a mat card reorders its row for free', () => {
    const game = newGame();
    startBattle(game);
    const p = game.player(0);
    const a = Card.fromData(cardData.charizardsCards.dragonClaw);
    const b = Card.fromData(cardData.charizardsCards.fireSpin);
    p.mat.attackMoves.push(a, b);
    const ep = p.ep;
    game.dispatch({ actionType: 'MOVE_MAT', moveId: b.id, target: 0 }, 0);
    expect(game.player(0).mat.attackMoves.map(c => c.id)).toEqual([b.id, a.id]);
    expect(game.player(0).ep).toBe(ep);
  });
});

describe('preview (confirmation pop-ups)', () => {
  test('reports the cost of placing a move without doing it', () => {
    const game = newGame(21);
    startBattle(game);
    const p = game.player(0);
    const move = p.hand.find(c => c.isAttackMove() || c.isDefenseMove());
    const ep = p.ep;
    const pre = game.preview({ actionType: 'PLACE_MOVE', moveId: move.id }, 0);
    expect(pre.ok).toBe(true);
    expect(pre.title).toBe('Confirm EP Cost?');
    expect(pre.cost.ep).toBe(2);
    expect(game.player(0).ep).toBe(ep);   // nothing changed
    expect(game.player(0).hand).toContain(move);
  });

  test('explains why an action is not allowed', () => {
    const game = newGame();
    startBattle(game);
    const pre = game.preview({ actionType: 'LEVEL_UP' }, 0);   // only 8 EP / 7 AP
    expect(pre.ok).toBe(true);
    game.player(0).ep = 1;
    expect(game.preview({ actionType: 'LEVEL_UP' }, 0).ok).toBe(false);
    expect(game.levelUpStatus(0).reason).toMatch(/Needs 5 EP/);
  });
});

describe('getValidActions', () => {
  test('only lists actions the engine would accept', () => {
    const game = newGame(9);
    startBattle(game);
    const valid = game.getValidActions(0);
    expect(valid.length).toBeGreaterThan(0);
    for (const a of valid) expect(game.canDo(a, 0)).toBe(true);
    expect(valid.some(a => a.actionType === 'END_MAIN')).toBe(true);
    expect(game.getValidActions(1)).toEqual([]);   // not the opponent's turn
  });
});

describe('Mock opponent (getOpponentAction)', () => {
  afterEach(() => jest.useRealTimers());

  test('waits about 1.5 seconds, then returns one valid action as plain JSON', async () => {
    jest.useFakeTimers();
    const game = newGame(4);
    startBattle(game);
    game.dispatch({ actionType: 'END_MAIN' }, 0);
    game.dispatch({ actionType: 'SKIP_ATTACK' }, 0);
    const pl = game.player(0);
    while (pl.hand.length > 5) pl.discardFromHand(pl.hand[0].id);
    game.dispatch({ actionType: 'END_TURN' }, 0);
    expect(game.decisionMaker()).toBe(1);

    let result = null;
    const pending = getOpponentAction(game, { rng: mulberry32(1) }).then(a => { result = a; });
    await jest.advanceTimersByTimeAsync(1400);
    expect(result).toBeNull();                 // still "thinking"
    await jest.advanceTimersByTimeAsync(200);
    await pending;
    expect(result).not.toBeNull();
    expect(typeof result.actionType).toBe('string');
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);   // plain JSON
    expect(game.canDo(result, 1)).toBe(true);
  });

  test('never returns an illegal action', async () => {
    const game = newGame(6);
    startBattle(game);
    // make it the opponent's turn
    game.dispatch({ actionType: 'END_MAIN' }, 0);
    game.dispatch({ actionType: 'SKIP_ATTACK' }, 0);
    const pl = game.player(0);
    while (pl.hand.length > 5) pl.discardFromHand(pl.hand[0].id);
    game.dispatch({ actionType: 'END_TURN' }, 0);
    for (let i = 0; i < 30 && game.decisionMaker() === 1; i++) {
      const a = await getOpponentAction(game, { delayMs: 0, rng: mulberry32(100 + i) });
      expect(() => game.dispatch(a, 1)).not.toThrow();
    }
  });

  test('chooseRandomAction handles an empty list', () => {
    expect(chooseRandomAction([])).toBeNull();
  });
});

describe('Whole games: the mock AI plays both sides', () => {
  async function autoPlay(seed) {
    const rng = mulberry32(seed);
    const game = Game.create({ cardData, pokemon: ['charizard', 'pikachu'], rng });
    const choices = ['charizard', 'gengar', 'pikachu', 'umbreon'];
    void choices;

    // free setup for both
    for (let guard = 0; game.phase === Phases.SETUP && guard < 40; guard++) {
      for (const who of [0, 1]) {
        if (game.phase !== Phases.SETUP) break;
        const valid = game.getValidActions(who);
        if (valid.length) game.dispatch(await getOpponentAction(game, { actor: who, delayMs: 0, rng }), who);
      }
    }
    expect(game.phase).toBe(Phases.MAIN);

    let actions = 0;
    while (!game.winner && actions < 4000) {
      const who = game.decisionMaker();
      const a = await getOpponentAction(game, { actor: who, delayMs: 0, rng });
      game.dispatch(a, who);
      actions++;
      for (const i of [0, 1]) expect(totalCards(game.player(i))).toBe(60);   // no card is ever lost or duplicated
    }
    return { game, actions };
  }

  test.each([1, 2, 3, 4, 5, 6])('seed %i plays without errors and keeps every card accounted for', async (seed) => {
    const { game, actions } = await autoPlay(seed);
    expect(actions).toBeGreaterThan(10);
    for (const i of [0, 1]) {
      const pk = game.player(i).pokemon;
      expect(pk.hp).toBeLessThanOrEqual(pk.maxHp);
      expect(pk.hp).toBeGreaterThanOrEqual(0);
      expect(pk.level).toBeLessThanOrEqual(8);
    }
  }, 60000);
});
