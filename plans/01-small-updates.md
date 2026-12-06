# 01. Small updates

## A. One button to turn all prompts off and on

**Today:** `useGame.js` has `phaseTips` / `setPhaseTips` (localStorage `arena.phaseTips`), and the left panel (`PhaseBar`, `tips={{ show, onChange }}`) toggles only phase tips. Refused-move pop-ups always show. `ConfirmDialog` always shows.

**Change**
1. New `hooks/usePrompts.js` returns `{ promptsOn, setPromptsOn }`. It is stored under `arena.prompts` (`'off'` means off, default on). On first load, if the old `arena.phaseTips === 'off'` exists, treat prompts as off and then delete the old key. The hook lives in `App` and is passed to `useGame` and the start screen, because the start screen exists before any game does.
2. `useGame`: drop its own `phaseTips` state and take `promptsOn` as an input.
   - `tip` is `null` when prompts are off.
   - `showNotice` still fills the side-panel text (4 s) but skips the pop-up when prompts are off.
3. `App.jsx` `confirmAction`: when prompts are off, call the action straight away (the same path as "Confirm") instead of `setConfirm`. Do this in one place so every confirm (attack, defend, place, sell, use, draw, level up, discard) is covered.
4. `PhaseBar` (`GameChrome.jsx`): replace the tips switch with one button, "💬 Prompts: On / Off", in the side panel. It sits next to the opponent toggle and has a tooltip: "Turns every pop-up on or off: phase tips, confirmations and refused-move notices."
5. Remove the "Don't show phase tips" link inside `InfoPopup`. It becomes a "Turn off all prompts" link wired to the same setter. Its helper text says the button is in the left panel.
6. Not touched, even when prompts are off: `QuestionDialog`, `SyncDialog`, game-over (see open question 1 in PLAN.md).

## B. One style for every prompt

New `components/PromptFrame.jsx` wraps `InfoPopup` (error and phase), `ConfirmDialog`, `QuestionDialog`, `SyncDialog`, and the plan-3 tutorial finish overlay. Each of those keeps its own content and only swaps its outer `<div className="… bg-neutral-900 border …">` for `<PromptFrame>`.

- **Background:** `/assets/optimized/promptImage/pikachuInPokeball.webp`, with `background-size: cover` and `background-position: center`.
- **Dimming:** a layer between the image and the text, `linear-gradient(rgba(0,0,0,.55), rgba(0,0,0,.70))`. If the image is bright, raise the opacity. I will tune it on screen until body text clears WCAG AA (4.5:1) against the brightest part.
- **Stroke and radius:** `border: 3px solid <accent>`, `border-radius: 1.25rem`, with a soft outer glow in the same accent. The dim layer shares the radius via `overflow-hidden`.
- **Colours:** matched to the image, not guessed from memory. I can't view the image, so a small throwaway script (`sharp` `.stats()` plus a resize to a few pixels) reports its dominant colours. Expected from the name: Poké Ball red and white, Pikachu yellow. Provisional palette until the script confirms:
  - stroke and title: Pikachu yellow `#facc15`
  - secondary accent (buttons, error variant): Poké Ball red `#ef4444`
  - body text: near-white `#fff7e6` with a faint dark `text-shadow` for legibility
  - Confirm button: yellow with dark text. Cancel button: translucent white.
- **Error vs. info:** all prompts look the same. The title text colour and a ⚠️ / 📋 icon differ, but the frame, image and stroke don't.
- **Shared parts:** the ✕ close button, Escape handling and the backdrop click-outside all live in `PromptFrame`, so the five dialogs stop duplicating that code.
- **Layout:** keep the current `max-w-sm`/`max-w-md` widths and the `.app-screen` / z-index values (`9650`, `9700`) so stacking is unchanged.
- **Preload:** add the prompt image to `useDeckPreloader` so the first prompt doesn't flash empty.

## C. Flip the opponent's mat 180° (nothing else moves)

**Today:** `PlayerMat` already supports `flipped` (`rotate-180`), but `App.jsx` doesn't pass it for the opponent. The opponent's held slot is a `SideSlot side="right"`, placed outside the mat's right edge.

**Hard requirement:** the held item slot does **not move at all**. Its on-screen centre stays exactly where it is today. The only change to it is a 180° rotation around its own centre.

**Change:**
1. `App.jsx`: opponent `<PlayerMat … flipped />` (the mat rotates 180° around its own centre).
2. Held slot: the slot is drawn inside the mat box, so the mat's rotation would carry it to the other side of the screen. To cancel that, `PlayerMat.jsx` (~line 861) places it at the mirror-image position inside the rotated box. The slot's width is `W`, and it is currently at `left = 100 + 2.4` (% of mat width). Mirrored, it is `left = 100 − (102.4 + W) = −(W + 2.4)`, with `top` unchanged because it is vertically centred. The mat's 180° turn then puts the slot's centre back at the exact spot it occupies now, and the slot ends up rotated 180° about its own centre.
   - Implementation: change the opponent `SideSlot` to the existing `side="left"`, `col={0}` placement (the same maths the player's slots use). No new numbers.
   - Fallback if the check below shows even a sub-pixel shift: render the slot as a sibling *outside* the rotated box, at its current coordinates, with `transform: rotate(180deg)` and the default centre origin. Nothing else is touched.

**Proof it didn't move:** before the change, record the slot's `getBoundingClientRect()` (centre x/y, width, height) at 1280×720 and one other size, using `window.__arena` in the dev server. After the change the centre must match to within 0.5 px. I'll report both sets of numbers.

**What must not change:** `MatArea shift={-1}`, `reserveLeft`, `slotsReserve`, `marginRight` and the opponent `HandRow`. The layout box of a rotated element doesn't change, so nothing else should move. Also compare before/after screenshots of the whole opponent row (hand, bar and mat edges).

**Things to check after the flip**
- The box shadow flips direction (10 px down becomes 10 px up). If it looks wrong, move the shadow and outline to a non-rotated wrapper.
- Hover and click rects for opponent cards still open the overlay and preview in the right place (`getBoundingClientRect` handles rotation). Tooltips on the held slot use `side="right"`. If they open toward the wrong side, give `Tooltip` a flipped side.
- Opponent discard-pile right-click and "Expand" still work.
- `CardBonusBadge` text and the dials render upside-down. This is expected for a "real person across the table" look.
- Touch: long-press and drag still work on the opponent mat (read-only, so only click and hover).

## Files touched
`hooks/usePrompts.js` (new), `components/PromptFrame.jsx` (new), `hooks/useGame.js`, `App.jsx`, `components/GameChrome.jsx`, `components/PlayerMat.jsx`, `hooks/useDeckPreloader.js`, `scripts/optimizeAssets.js` (if needed).
