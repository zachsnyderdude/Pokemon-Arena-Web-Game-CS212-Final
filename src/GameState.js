/**
 * GameState State Machine & Turn Controller
 * Implements Sections 1, 3, 4 of SPECS.md
 */

const {
  Phases,
  Rules,
  Tokens,
  StatusEffects
} = require('./Constants');
const CombatEngine = require('./CombatEngine');

class GameState {
  constructor({ player1, player2 }) {
    if (!player1 || !player2) {
      throw new Error('GameState requires two players');
    }
    this.player1 = player1;
    this.player2 = player2;

    this.activePlayerIndex = 0; // 0 for player1, 1 for player2
    this.phase = Phases.SETUP;
    this.turnNumber = 1;
    this.winner = null;
    this.combatLog = [];

    this.pendingAttack = null;         // { attackerIndex, attackCard } while the defender is choosing a defense
    this.setupReady = [false, false];  // each player presses "ready" once their free setup placement is done
    this.eventLog = [];                // human readable play-by-play, newest last
    this.pendingSync = [];             // Umbreon's Synchronize questions waiting for an answer: { playerId, umbreonId, status }
  }

  /** The environment card effects run in: turn number, play-by-play and the Synchronize queue. */
  effectEnv() {
    return {
      turn: this.turnNumber,
      log: (m) => this.log(m),
      queueSync: (entry) => this.pendingSync.push(entry)
    };
  }

  /**
   * Answer the first waiting Synchronize question for `player`: pay 3 EP to avoid the status effect,
   * or receive the same status effect Umbreon got.
   */
  resolveSync(player, pay) {
    const entry = this.pendingSync[0];
    if (!entry) throw new Error('There is no Synchronize question to answer.');
    if (entry.playerId !== player.id) throw new Error('Waiting for the other player to answer Synchronize.');
    if (pay) {
      if (player.ep < 3) throw new Error(`Not enough EP to pay for Synchronize. Requires 3 EP, has ${player.ep} EP.`);
      player.ep -= 3;
      this.log(`${player.name} paid 3 EP to avoid Synchronize.`);
    } else if (player.pokemon.addStatusEffect(entry.status, entry.umbreonId)) {
      this.log(`Synchronize: ${player.name} is affected by ${entry.status.charAt(0) + entry.status.slice(1).toLowerCase()} too.`);
    } else {
      this.log(`${player.name} is immune to the Synchronize effect.`);
    }
    this.pendingSync.shift();
  }

  /** Append a line to the play-by-play log (kept to the latest 200 lines). */
  log(message) {
    this.eventLog.push(message);
    if (this.eventLog.length > 200) this.eventLog.shift();
  }

  playerIndex(player) {
    return player === this.player1 ? 0 : 1;
  }

  get activePlayer() {
    return this.activePlayerIndex === 0 ? this.player1 : this.player2;
  }

  get defendingPlayer() {
    return this.activePlayerIndex === 0 ? this.player2 : this.player1;
  }

  /**
   * Initializes the game:
   * Setup Phase: At the start of the game, players draw 5 cards.
   * Before anyone takes their first turn, players may place 1 attack move and 1 defense move for free.
   */
  startSetup() {
    this.phase = Phases.SETUP;
    this.player1.drawInitialHand();
    this.player2.drawInitialHand();
  }

  /**
   * Setup Phase placement for a player (free move placement).
   */
  setupPlaceMove(player, cardOrId) {
    if (this.phase !== Phases.SETUP) {
      throw new Error('Can only do free setup placement during SETUP phase');
    }
    const card = typeof cardOrId === 'string'
      ? player.hand.find(c => c.id === cardOrId)
      : cardOrId;
    if (!card) {
      throw new Error('Card is not in player hand');
    }
    const kind = card.isAttackMove() ? 'attack' : card.isDefenseMove() ? 'defense' : null;
    if (kind && player.setupPlaced[kind]) {
      throw new Error(`You already placed your free ${kind} move`);
    }
    const placed = player.placeMove(card, true);
    player.setupPlaced[kind] = true;
    return placed;
  }

  /**
   * A player is done with the free setup placement. When both players are ready the game starts.
   */
  markSetupReady(player) {
    if (this.phase !== Phases.SETUP) {
      throw new Error('Game is not in SETUP phase');
    }
    this.setupReady[this.playerIndex(player)] = true;
    if (this.setupReady[0] && this.setupReady[1]) {
      this.finishSetup();
    }
  }

  /**
   * Transitions from SETUP to Turn 1 UPKEEP.
   */
  finishSetup() {
    if (this.phase !== Phases.SETUP) {
      throw new Error('Game is not in SETUP phase');
    }
    this.startTurn();
  }

  /**
   * Starts a turn with Upkeep Phase.
   */
  startTurn() {
    this.phase = Phases.UPKEEP;
    this.activePlayer.resetTurnCounters();

    // Clear opponent's cursed move from prior turn if any
    this.activePlayer.pokemon.cursedMoveId = null;

    // Card effects that were waiting for this player's turn start now (Curse, Snarl, Giga Impact ...)
    const fx = this.activePlayer.fx;
    fx.thisTurn = fx.nextTurn;
    fx.nextTurn = {};
    this.activePlayer.pokemon.passiveOff = !!fx.thisTurn.passiveOff;

    this.resolveUpkeepPhase();
  }

  /**
   * Executes the Upkeep Phase:
   * 1. Resolve active status effects (Bleed, Burn, Poison)
   * 2. Resolve upkeep tokens (EP Boost/Drain, AP Boost/Drain)
   * 3. Account for Frozen: "gains 1 less EP"
   * 4. Gain base 3 EP and 2 AP
   * 5. Draw 1 card
   */
  resolveUpkeepPhase() {
    if (this.phase !== Phases.UPKEEP) {
      throw new Error(`Cannot run upkeep while in ${this.phase} phase`);
    }

    const player = this.activePlayer;
    const pokemon = player.pokemon;

    // Umbreon's Taunt: "ignore any status effects on you" during this upkeep
    const ignoreStatuses = !!player.fx.thisTurn.ignoreStatuses;
    const isFrozen = !ignoreStatuses && pokemon.hasStatusEffect(StatusEffects.FROZEN);
    if (ignoreStatuses) this.log(`${player.name} ignores their status effects this upkeep.`);

    // 1. Resolve status damage (Binding Band: Bleed / Poison applied by its holder deal +1 damage)
    const extraStatusDamage = {};
    for (const status of [StatusEffects.BLEED, StatusEffects.POISON]) {
      const sourceId = pokemon.statusSources[status];
      const source = [this.player1, this.player2].find(p => p.id === sourceId);
      if (source && source.heldItem && source.heldItem.card.id === 'bindingBand') {
        extraStatusDamage[status] = 1;
      }
    }
    const statusDamage = ignoreStatuses ? 0 : pokemon.resolveUpkeepStatusDamage(extraStatusDamage);
    if (statusDamage > 0) this.log(`${player.name} takes ${statusDamage} damage from status effects.`);

    // Check if player's pokemon fainted from status damage
    if (pokemon.isFainted()) {
      this.checkVictoryCondition();
      return;
    }

    // 2. Resolve Upkeep Tokens
    let bonusEp = 0;
    let bonusAp = 0;

    // EP Boost / Drain
    if (pokemon.hasToken(Tokens.EP_BOOST)) {
      pokemon.consumeToken(Tokens.EP_BOOST);
      if (!isFrozen) {
        bonusEp += 2;
      }
    }
    if (pokemon.hasToken(Tokens.EP_DRAIN)) {
      pokemon.consumeToken(Tokens.EP_DRAIN);
      bonusEp -= 1;
    }

    // AP Boost / Drain
    if (pokemon.hasToken(Tokens.AP_BOOST)) {
      pokemon.consumeToken(Tokens.AP_BOOST);
      if (!isFrozen) {
        bonusAp += 2;
      }
    }
    if (pokemon.hasToken(Tokens.AP_DRAIN)) {
      pokemon.consumeToken(Tokens.AP_DRAIN);
      bonusAp -= 1;
    }

    // 3. Frozen effect: "gains 1 less EP"
    let baseEpGain = Rules.UPKEEP_EP_GAIN;
    if (isFrozen) {
      baseEpGain -= 1;
    }

    // 4. Apply EP & AP gains
    const totalEpGain = Math.max(0, baseEpGain + bonusEp);
    const totalApGain = Math.max(0, Rules.UPKEEP_AP_GAIN + bonusAp);

    player.ep += totalEpGain;
    player.ap += totalApGain;

    // Held item upkeep: Leftovers heals 1 HP each upkeep; timed items are discarded when used up
    if (player.heldItem) {
      if (player.heldItem.card.id === 'leftOvers') {
        pokemon.heal(1);
      }
      if (player.heldItem.remaining !== null) {
        player.heldItem.remaining -= 1;
        if (player.heldItem.remaining <= 0) {
          const done = player.discardHeldItem();
          this.log(`${player.name}'s ${done.name} wore off and was discarded.`);
        }
      }
    }

    // 5. Draw 1 card
    player.drawCard();

    // Transition to MAIN phase
    this.phase = Phases.MAIN;
  }

  /**
   * Transition from MAIN to ATTACK phase.
   */
  enterAttackPhase() {
    if (this.phase !== Phases.MAIN) {
      throw new Error(`Cannot enter attack phase from ${this.phase}`);
    }
    this.phase = Phases.ATTACK;
  }

  /**
   * Perform attack in ATTACK phase.
   */
  performAttack({ attackCard, defenseCard = null, options = {} }) {
    if (this.phase !== Phases.ATTACK) {
      throw new Error(`Attacks can only be performed during ATTACK phase, current phase is ${this.phase}`);
    }

    if (this.activePlayer.attacksPerformedThisTurn >= 1) {
      throw new Error('Only one attack can be performed per turn');
    }

    this.phase = Phases.DEFENSE;

    const result = CombatEngine.executeAttack({
      attackerPlayer: this.activePlayer,
      defenderPlayer: this.defendingPlayer,
      attackCard,
      defenseCard,
      options,
      env: this.effectEnv()
    });

    this.combatLog.push({
      turn: this.turnNumber,
      attacker: this.activePlayer.name,
      defender: this.defendingPlayer.name,
      result
    });

    this.checkVictoryCondition();

    // Attack is finished, ready for turn end (unless that attack won the game)
    if (!this.winner) {
      this.phase = Phases.TURN_END;
    }
    return result;
  }

  /**
   * Declare an attack in the ATTACK phase. The attack is checked (card on the mat, enough AP,
   * Confusion, Cursed Body) and then waits for the defender to choose a defense (or none)
   * with resolveDefense(). Phase becomes DEFENSE while it waits.
   */
  declareAttack({ attackCard, attackOptions = {} }) {
    if (this.phase !== Phases.ATTACK) {
      throw new Error(`Attacks can only be declared during ATTACK phase, current phase is ${this.phase}`);
    }
    if (this.activePlayer.attacksPerformedThisTurn >= 1) {
      throw new Error('Only one attack can be performed per turn');
    }
    CombatEngine.validateAttack({ attackerPlayer: this.activePlayer, attackCard, attackOptions });

    this.pendingAttack = { attackerIndex: this.activePlayerIndex, attackCard, options: attackOptions };
    this.phase = Phases.DEFENSE;
    this.log(`${this.activePlayer.name} attacks with ${attackCard.name}!`);
  }

  /**
   * The defender answers the pending attack with a defense card from their mat, or null for none.
   * The attack then resolves and the turn moves to TURN_END (or the game ends).
   */
  resolveDefense({ defenseCard = null, options = {} } = {}) {
    if (this.phase !== Phases.DEFENSE || !this.pendingAttack) {
      throw new Error('There is no attack to defend against');
    }
    const { attackCard, options: attackOptions = {} } = this.pendingAttack;
    const defender = this.defendingPlayer;

    // Ember: the attacker paid to choose which defense move the target uses
    const forcedId = attackOptions.forceDefense || null;
    let defenseApCost = 0;
    if (defenseCard) {
      defenseApCost = CombatEngine.validateDefense({
        defenderPlayer: defender,
        attackerPokemon: this.activePlayer.pokemon,
        defenseCard,
        forcedDefenseId: forcedId
      }).cost;
    } else if (forcedId) {
      const forced = defender.mat.defenseMoves.find(c => c.id === forcedId);
      let affordable = false;
      try {
        CombatEngine.validateDefense({ defenderPlayer: defender, attackerPokemon: this.activePlayer.pokemon, defenseCard: forced });
        affordable = true;
      } catch { /* cannot be used: the target takes the hit without a defense */ }
      if (affordable) throw new Error(`Ember: you must defend with ${forced.name}.`);
    }
    CombatEngine.validateDefenderOptions({ defenderPlayer: defender, defenseApCost, options });

    const result = CombatEngine.executeAttack({
      attackerPlayer: this.activePlayer,
      defenderPlayer: this.defendingPlayer,
      attackCard,
      defenseCard,
      options,
      attackOptions,
      env: this.effectEnv()
    });

    this.combatLog.push({
      turn: this.turnNumber,
      attacker: this.activePlayer.name,
      defender: this.defendingPlayer.name,
      result
    });
    const blocked = defenseCard ? ` (blocked with ${defenseCard.name})` : ' (no defense)';
    this.log(`${this.defendingPlayer.name} takes ${result.finalDamage} damage${blocked}.`);

    this.pendingAttack = null;
    this.phase = Phases.TURN_END;
    this.checkVictoryCondition();
    return result;
  }

  /**
   * Skip attacking phase directly to TURN_END
   */
  skipAttack() {
    if (this.phase !== Phases.ATTACK && this.phase !== Phases.MAIN) {
      throw new Error(`Cannot skip attack from ${this.phase}`);
    }
    this.phase = Phases.TURN_END;
  }

  /**
   * End current turn and switch to next player.
   * Enforces hand size limit (max 5 cards).
   *
   * @param {Array<string>} discardCardIds - Cards discarded if hand exceeds 5
   */
  endTurn(discardCardIds = []) {
    if (this.phase !== Phases.TURN_END && this.phase !== Phases.MAIN && this.phase !== Phases.ATTACK) {
      throw new Error(`Cannot end turn from phase ${this.phase}`);
    }
    if (this.winner) {
      throw new Error('The game is over');
    }

    // Check hand limit
    this.activePlayer.enforceHandLimit(discardCardIds);

    // Card-effect bookkeeping for the turn that is ending
    const ending = this.activePlayer;
    ending.fx.lastTurnDamageDealt = ending.fx.turnDamageDealt;
    ending.fx.turnDamageDealt = 0;
    ending.fx.thisTurn = {};
    ending.fx.airBalloon = false;     // Air Balloon only lasts for the turn it was used
    ending.pokemon.passiveOff = false;

    // Switch active player
    this.activePlayerIndex = this.activePlayerIndex === 0 ? 1 : 0;
    this.turnNumber += 1;

    // Start next player's upkeep
    this.startTurn();
  }

  /**
   * Checks if either Pokémon HP has reached 0.
   */
  checkVictoryCondition() {
    if (this.player1.pokemon.isFainted()) {
      this.winner = this.player2;
      this.phase = Phases.GAME_OVER;
      return this.player2;
    }
    if (this.player2.pokemon.isFainted()) {
      this.winner = this.player1;
      this.phase = Phases.GAME_OVER;
      return this.player1;
    }
    return null;
  }
}

module.exports = GameState;
