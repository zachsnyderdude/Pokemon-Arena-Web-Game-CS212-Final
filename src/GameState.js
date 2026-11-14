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
    return player.placeMove(cardOrId, true);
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

    // 1. Resolve status damage
    const statusDamage = pokemon.resolveUpkeepStatusDamage();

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
      if (!pokemon.hasStatusEffect(StatusEffects.FROZEN)) {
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
      if (!pokemon.hasStatusEffect(StatusEffects.FROZEN)) {
        bonusAp += 2;
      }
    }
    if (pokemon.hasToken(Tokens.AP_DRAIN)) {
      pokemon.consumeToken(Tokens.AP_DRAIN);
      bonusAp -= 1;
    }

    // 3. Frozen effect: "gains 1 less EP"
    let baseEpGain = Rules.UPKEEP_EP_GAIN;
    if (pokemon.hasStatusEffect(StatusEffects.FROZEN)) {
      baseEpGain -= 1;
    }

    // 4. Apply EP & AP gains
    const totalEpGain = Math.max(0, baseEpGain + bonusEp);
    const totalApGain = Math.max(0, Rules.UPKEEP_AP_GAIN + bonusAp);

    player.ep += totalEpGain;
    player.ap += totalApGain;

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
      options
    });

    this.combatLog.push({
      turn: this.turnNumber,
      attacker: this.activePlayer.name,
      defender: this.defendingPlayer.name,
      result
    });

    this.checkVictoryCondition();

    // Attack is finished, ready for turn end
    this.phase = Phases.TURN_END;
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

    // Check hand limit
    this.activePlayer.enforceHandLimit(discardCardIds);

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
      return this.player2;
    }
    if (this.player2.pokemon.isFainted()) {
      this.winner = this.player1;
      return this.player1;
    }
    return null;
  }
}

module.exports = GameState;
