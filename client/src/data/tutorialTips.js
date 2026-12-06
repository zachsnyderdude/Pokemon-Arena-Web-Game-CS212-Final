/**
 * tutorialTips.js
 *
 * The scripted text of the 3-turn tutorial. Same { title, lines } shape as phaseTips.js, so the
 * normal pop-up shows it. Costs come from the engine's Rules so they stay right if a number changes.
 */
import { Rules } from '../engine'

export const TUTORIAL_TURNS = 3

/** What each of your 3 turns focuses on (shown in the Main Phase prompt). */
function mainFocus(turn) {
  if (turn <= 1) {
    return [
      `Place a move: drag an attack or defense card from your hand onto your mat (${Rules.MOVE_PLACE_EP_COST} EP, gives ${Rules.MOVE_PLACE_AP_GAIN} AP).`,
      `Sell a card you don't need: drag it to the Sell slot (+${Rules.CARD_SELL_EP_GAIN} EP and +${Rules.CARD_SELL_AP_GAIN} AP).`,
    ]
  }
  if (turn === 2) {
    return [
      'Use an item: drag an item card to the Use slot (1 per turn). Held items go in the Held slot and stay active for a few turns.',
      `Draw an extra card by clicking your deck (${Rules.EXTRA_CARD_EP_COST} EP), or Refine to keep 1 of your top 3 cards (${Rules.REFINE_EP_COST} EP).`,
    ]
  }
  return [
    `Level up (${Rules.LEVEL_UP_EP_COST} EP + ${Rules.LEVEL_UP_AP_COST} AP): it heals 3 HP and gives stat points to spend.`,
    'Place or sell more cards so you have enough AP for a strong attack.',
  ]
}

export function tutorialPhaseTip(phase, turn) {
  const t = Math.max(1, Math.min(TUTORIAL_TURNS, turn || 1))
  const head = `Tutorial · Turn ${t} of ${TUTORIAL_TURNS}`
  switch (phase) {
    case 'SETUP':
      return {
        title: 'Tutorial · Setup',
        lines: [
          'Welcome! You are in the Setup Phase. Before the first turn you put your first moves on your mat.',
          'You should now drag 1 attack move and 1 defense move from your hand onto your mat. These first two are free.',
          'Then press "Ready: Start Battle" on the left. The tutorial lasts 3 of your turns.',
          'Tip: left-click any card to enlarge it and read what it does.',
        ],
      }
    case 'MAIN':
      return {
        title: `${head} · Main Phase`,
        lines: [
          'It’s your turn now. You are in the Main Phase.',
          `Upkeep is done: you gained ${Rules.UPKEEP_EP_GAIN} EP and ${Rules.UPKEEP_AP_GAIN} AP and drew 1 card.`,
          'You should now choose between:',
          ...mainFocus(t),
          'When you are ready, press "Go to Attack".',
        ],
      }
    case 'ATTACK':
      return {
        title: `${head} · Attacking Phase`,
        lines: [
          'You are now in the Attacking Phase. You may make ONE attack this turn.',
          'You should now choose between: attacking, or skipping the attack.',
          'To attack, right-click an attack card on your mat (red glow) and choose Attack. You pay its AP cost.',
          'To skip, press "Skip Attack".',
        ],
      }
    case 'DEFENSE':
      return {
        title: `${head} · Defense Phase`,
        lines: [
          'Your opponent is attacking you, so you are in the Defense Phase. The attack is shown on the left.',
          'You should now choose between: defending, or taking the hit.',
          'To defend, right-click a defense card on your mat (blue glow) and choose Defend. You pay its AP cost.',
          'To take the full hit and save your AP, press "No Defense".',
        ],
      }
    case 'TURN_END':
      return {
        title: `${head} · End of Turn`,
        lines: [
          'You are now in the End of Turn Phase.',
          `You can hold at most ${Rules.MAX_HAND_SIZE} cards. You should now drag any extra cards to your discard pile.`,
          t >= TUTORIAL_TURNS
            ? 'This is your last tutorial turn. Press "End Turn" to finish the tutorial.'
            : 'Then press "End Turn" to hand over to your opponent.',
        ],
      }
    default:
      return null
  }
}

const INTRO = {
  ATTACK: 'This is an attack prompt. You can confirm this after reading it so you know how much AP it uses and how much damage you will do.',
  DEFEND: 'This is a defense prompt. You can confirm this after reading it so you know how much AP it uses and how much damage it blocks.',
  NO_DEFENSE: 'This is a no-defense prompt. You can confirm this after reading it so you know you will take the full hit.',
  PLACE_MOVE: 'This is a placement prompt. You can confirm this after reading it so you know how much EP it costs and how much AP it gives.',
  SELL_CARD: 'This is a sell prompt. You can confirm this after reading it so you know how much EP and AP you will get.',
  DISCARD_CARD: 'This is a discard prompt. You can confirm this after reading it so you know which card leaves your hand.',
  USE_ITEM: 'This is an item prompt. You can confirm this after reading it so you know what the item does and what it costs.',
  LEVEL_UP: 'This is a level-up prompt. You can confirm this after reading it so you know how much EP and AP it costs.',
  DRAW_EXTRA: 'This is a draw prompt. You can confirm this after reading it so you know how much EP the extra card costs.',
  REFINE: 'This is a refine prompt. You can confirm this after reading it so you know how much EP it costs before you pick a card.',
}

/** First line of a confirmation prompt during the tutorial (or null for actions without a script). */
export function tutorialConfirmIntro(actionType) {
  return INTRO[actionType] ?? 'This is a confirmation prompt. You can confirm this after reading it so you know what it costs.'
}
