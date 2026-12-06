/**
 * battleEvents.js
 *
 * Turns what the engine just did into the events the battle scene plays (components/BattleScene.jsx).
 * No rules here: the numbers come straight from the engine's own combat result.
 *   attack   a move was declared                        { side, moveId }
 *   defense  a defense move was used, attack resolved   { side, moveId, damage, block, evaded, fainted }
 *   resolve  no defense, attack resolved                { side (defender), damage, block: 0, ... }
 * `side` is who the event is about: 'player' (you) or 'opponent'.
 */
export function battleEventsFor(game, action, actor, prevCombatLength, mySeat = 0) {
  const side = actor === mySeat ? 'player' : 'opponent'
  const type = action && action.actionType
  if (type === 'ATTACK') return [{ kind: 'attack', side, moveId: action.moveId }]
  if (type === 'DEFEND' || type === 'NO_DEFENSE') {
    const log = game.state.combatLog
    if (!log || log.length <= prevCombatLength) return []
    const r = log[log.length - 1].result
    return [{
      kind: type === 'DEFEND' ? 'defense' : 'resolve',
      side,
      moveId: action.moveId,
      damage: r.finalDamage ?? 0,
      block: r.blockValue ?? 0,
      evaded: !!r.evaded,
      fainted: !!r.isDefenderFainted,
    }]
  }
  return []
}
