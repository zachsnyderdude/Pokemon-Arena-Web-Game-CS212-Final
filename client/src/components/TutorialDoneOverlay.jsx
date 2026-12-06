/**
 * TutorialDoneOverlay.jsx
 *
 * Shown when the 3-turn tutorial is over. Built on PromptFrame so it looks like every other prompt.
 * The player can go back to the start screen and, with the checkbox, turn prompts off for all their
 * future games (remembered in the browser through usePrompts).
 */
import { useState } from 'react'
import PromptFrame, { PromptTitle } from './PromptFrame'
import { promptButton } from '../data/promptStyle'

export default function TutorialDoneOverlay({ onBack }) {
  const [turnOff, setTurnOff] = useState(false)
  return (
    <PromptFrame z="z-[9900]" maxW="max-w-md" backdrop="bg-black/70" label="Tutorial complete" dataAttrs={{ 'data-tutorial-done': true }}>
      <PromptTitle>Tutorial complete!</PromptTitle>
      <div className="flex flex-col gap-2 text-sm leading-snug mb-4">
        <div>You finished the tutorial. You can replay it any time from the start screen.</div>
        <label className="flex items-start gap-2 mt-2 cursor-pointer select-none">
          <input type="checkbox" className="mt-0.5" checked={turnOff} onChange={(e) => setTurnOff(e.target.checked)} data-turn-off-prompts />
          <span>
            Turn off prompts for my future games.
            <span className="block text-xs text-white/75 mt-0.5">
              You can turn them back on any time with the <b>Prompts</b> button on the start screen, or the
              <b> Prompts</b> button in the left panel during a game.
            </span>
          </span>
        </label>
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={() => onBack(turnOff)} className={promptButton.primary} autoFocus>
          Back to start screen
        </button>
      </div>
    </PromptFrame>
  )
}
