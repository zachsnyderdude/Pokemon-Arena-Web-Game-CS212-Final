/**
 * phaseTips.js
 *
 * The "what can I do now?" pop-up shown when one of YOUR phases starts (SPECS §4). Costs come from
 * the engine's Rules, so they stay right if a rule number changes. Players can switch these off.
 */
import { Rules } from '../engine'

export function phaseTip(phase) {
  switch (phase) {
    case 'SETUP':
      return {
        title: 'Setup',
        lines: [
          'Drag 1 attack move and 1 defense move from your hand onto your mat. These first two are free.',
          'Press "Ready — Start Battle ▶" on the left when you are done.',
          'Tip: left-click any card to enlarge it and read what it does.',
        ],
      }
    case 'MAIN':
      return {
        title: 'Your Main Phase',
        lines: [
          `Upkeep is done: status effects were resolved, you gained ${Rules.UPKEEP_EP_GAIN} EP and ${Rules.UPKEEP_AP_GAIN} AP, and drew 1 card.`,
          `Place a move: drag an attack / defense card onto your mat (${Rules.MOVE_PLACE_EP_COST} EP, gives ${Rules.MOVE_PLACE_AP_GAIN} AP).`,
          `Sell a card: drag it to the Sell slot (+${Rules.CARD_SELL_EP_GAIN} EP, +${Rules.CARD_SELL_AP_GAIN} AP).`,
          'Use an item: drag it to the Use slot (1 item per turn). Held items go in the Held slot.',
          `Draw an extra card: click your deck (${Rules.EXTRA_CARD_EP_COST} EP). Refine: keep 1 of your top 3 cards (${Rules.REFINE_EP_COST} EP).`,
          `Level up (${Rules.LEVEL_UP_EP_COST} EP + ${Rules.LEVEL_UP_AP_COST} AP): heals 3 HP and gives stat points to spend.`,
          'When you are ready, press "Go to Attack ▶".',
        ],
      }
    case 'ATTACK':
      return {
        title: 'Your Attacking Phase',
        lines: [
          'You may make ONE attack this turn.',
          'Right-click an attack card on your mat (red glow) and choose Attack. You pay its AP cost.',
          'Your opponent then gets to defend before the damage is dealt.',
          'Don\'t want to attack? Press "Skip Attack ▶".',
        ],
      }
    case 'DEFENSE':
      return {
        title: 'Defend!',
        lines: [
          'Your opponent is attacking you. The attack is shown on the left.',
          'Right-click a defense card on your mat (blue glow) and choose Defend. You pay its AP cost.',
          'A defense card blocks card damage only, not stat bonus damage.',
          'Or press "No Defense" to take the full hit and save your AP.',
        ],
      }
    case 'TURN_END':
      return {
        title: 'End of Your Turn',
        lines: [
          `You can hold at most ${Rules.MAX_HAND_SIZE} cards. Drag any extras to your discard pile.`,
          'Press "End Turn ▶" to hand over to your opponent.',
        ],
      }
    default:
      return null
  }
}
