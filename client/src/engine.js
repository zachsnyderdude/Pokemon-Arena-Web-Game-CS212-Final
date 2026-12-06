/**
 * engine.js
 *
 * The client's single door to the game engine in ../src (bundled by the `game-engine` plugin in
 * vite.config.js). Components never contain game rules: they build an action object, call
 * game.dispatch(action, actor), and render whatever the engine's state says afterwards.
 */
import engine from 'virtual:engine'

export const {
  Game,
  ACTIONS,
  getOpponentAction,
  getOpponentDecision,
  resetLlmBreaker,
  isLlmBreakerOpen,
  StatCalculator,
  Phases,
  Rules,
  seededRng,
} = engine

export default engine
