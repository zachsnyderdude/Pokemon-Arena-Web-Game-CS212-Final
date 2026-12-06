# 03. Tutorial (3 turns)

Depends on plans 1 and 2 (`PromptFrame`, `usePrompts`, the start screen).

## Principle
The tutorial is the **real game** with scripted prompt text. There are no separate rules, and the engine still validates every move (CLAUDE.md "UI is thin"). The tutorial only changes: who plays, what the prompts say, when the game ends, and what happens next.

## 1. Tutorial mode

- `useGame.startGame(playerPokemon, opponentPokemon, { tutorial: true })` stores `tutorial = { active: true }`.
- Defaults: you are Pikachu and the opponent is Gengar (see PLAN.md open question 3). The opponent is forced to the Offline Bot, so no LLM calls are made, and the LLM toggle is disabled with a note while the tutorial runs.
- **Prompts forced on** during the tutorial, whatever the saved setting is (`effectivePrompts = promptsOn || tutorial.active`). The saved setting is not modified.
- **Predictability (to verify first):** look at `Deck`/`Game.create` for a seed or injectable RNG. If one exists, pass a fixed seed so the tutorial hand is always the same. If not, write the text to be hand-agnostic ("choose an attack card from your hand"), and add no engine changes.
- **Turn counting (to verify first):** check whether `game.state.turnNumber` counts each player's turn or both players' turns together. The tutorial counts *your* turns: `yourTurn = number of times you reached MAIN`. Tutorial ends right after you press End Turn on your 3rd turn, which is the moment control would pass to the opponent. If the game ends sooner (a win or a loss), the tutorial also ends and shows the finish overlay.
- **Setup phase** is shown as "Step 0": the prompt text explains the free first placement, but it does not count as one of the 3 turns.

## 2. Scripted phase prompts

New `data/tutorialTips.js`: `tutorialPhaseTip(phase, yourTurn)`, which returns the same `{ title, lines }` shape as `phaseTips.js`, so `PromptFrame` renders it with no new component. The existing `phaseTip()` stays for normal games. `useGame` picks tutorial or normal text at the point it builds `tip`.

Every line starts the way you asked. Draft wording (costs are read from the engine's `Rules`, as in `phaseTips.js`, so they stay right):

- **Setup:** "Welcome! Before the first turn you set up your mat. Drag 1 attack move and 1 defense move from your hand onto it. These first two are free. Then press 'Ready — Start Battle'."
- **Main (turn 1):** "It's your turn now. You are in the Main Phase. You should now choose between: placing a move on your mat, selling a card for EP and AP, using an item, drawing an extra card, or leveling up. When you're done, press 'Go to Attack'."
- **Main (turns 2–3):** same opening sentence, with a different suggestion each turn so the 3 turns teach different things:
  - Turn 1: placing moves and selling cards.
  - Turn 2: items, Held items, drawing and Refine.
  - Turn 3: leveling up, stat points and status effects.
- **Attack:** "You are now in the Attack Phase. You may make ONE attack. Right-click an attack card on your mat and choose Attack, or press 'Skip Attack'."
- **Defense:** "Your opponent is attacking, so you are in the Defense Phase. Right-click a defense card and choose Defend, or press 'No Defense'."
- **Turn end:** "You are in the End of Turn Phase. You can hold at most {MAX_HAND_SIZE} cards, so discard extras, then press 'End Turn'."

These lead lines are drafts and easy to edit in that one file. Everything stays plain text.

## 3. Scripted confirmation prompts

`App.jsx` `confirmAction` builds `{ title, lines }` from `game.preview`. In tutorial mode, prepend one explanatory line chosen by `actionType`:

| Action | Added first line |
|--------|------------------|
| attack | "This is an attack prompt. You can confirm this after reading it so you know how much AP it uses and how much damage you will do." |
| defend | "This is a defense prompt. Read how much AP it costs and how much damage it blocks, then confirm." |
| place move | "This is a placement prompt. Placing a move costs EP and gives AP; confirm after checking the cost." |
| sell / discard / use / draw / level up | Same pattern: "This is a … prompt. You can confirm after reading …" |

A small `tutorialConfirmIntro(actionType)` in `data/tutorialTips.js` holds these. The engine-supplied lines (real AP, EP and damage numbers) follow underneath unchanged.

Card questions (`QuestionDialog`) and Synchronize get the same treatment only if a generic one-line intro is easy ("This is a question from a card…"). Optional.

## 4. "Tutorial finished" overlay

New `components/TutorialDoneOverlay.jsx`, built on `PromptFrame` (so it matches every other prompt), shown over the board when the tutorial ends:

- Title: "🎉 Tutorial complete!"
- Short text: "You finished the tutorial. You can replay it any time from the start screen."
- Checkbox: "Turn off prompts for my future games." Underneath: "You can turn them back on from the **Prompts** button on the start screen, or the **Prompts** button in the left panel during a game."
- Button: "Back to start screen". It calls `setPromptsOn(!checked)` only if the box was ticked, then `endGame()` and `screen = 'start'`.
- **Persistence:** the choice goes through `usePrompts` into `localStorage` (`arena.prompts`), so it applies on every future visit without clicking the button again. If `localStorage` is blocked (private window), the setting only lasts for the session, and the overlay says so.

## 5. Edge cases

- Closing a tutorial prompt with ✕ or Escape works as normal. The tip for that phase doesn't reappear in the same phase.
- Player quits mid-tutorial (Reload game or Main Menu): `tutorial` is cleared with the game.
- Opponent's attack can arrive on any turn. The defense text appears only when it happens, so turn text must not promise it.
- If you can't afford the suggested action (low EP), the engine's refusal pop-up (also `PromptFrame`) explains why.
- Game-over during the tutorial: show the tutorial overlay in place of the normal "You Win / You Lose" screen.

## Checks

- Play the tutorial through with the Offline Bot: setup, 3 turns, then the overlay. Confirm that the lead-in line appears on every phase prompt and every confirm prompt.
- Tick the box, return to the start screen, reload the browser tab: prompts stay off and the start-screen button reads "Turn on prompts". Then start a normal game and confirm that no phase tips or confirmations appear.
- Untick, reload: prompts are on.
- Run the tutorial with prompts saved as off: the tutorial still shows its prompts, and the saved setting is unchanged afterwards.
- `npm run lint`, `npm run build`, and root `npm test`.

## Files touched
`data/tutorialTips.js` (new), `components/TutorialDoneOverlay.jsx` (new), `hooks/useGame.js`, `App.jsx`, `components/StartScreen.jsx`.
