# 02. Start screen

**Today:** with no game, `App.jsx` shows the Pokémon pick screen straight away (`if (!game)`, lines ~88–114).

## Flow

```
Start screen ──Start──────▶ Pokémon pick screen (existing) ──Start Battle!──▶ game
     │ ──Tutorial────────▶ tutorial game (plan 3)
     │ ──Rules───────────▶ rules site (new tab)
     │ ──Prompts On/Off──▶ toggles the shared setting (plan 1), label flips
     └ ──Reload game─────▶ reset to a clean start screen
```

`App` gets one `screen` state: `'start' | 'select'`. Once `game` exists the board shows as now. The `game-over` "Play Again" button and the tutorial finish overlay both return to `'start'`.

## Build

New `components/StartScreen.jsx`:
- **Full-screen background:** `/assets/optimized/startScreen/pokemonStartScreen.webp`, `cover`, centred. A faint dark tint on top keeps the box readable.
- **Menu box:** `/assets/optimized/startScreen/startSelection.webp` as the background of a centred box.
  - Box aspect ratio comes from the image's real dimensions (read with `sharp` metadata, since I don't view images). Size it with `aspect-ratio` and a `min()`-based width so it scales like the rest of the UI.
  - Buttons sit in a column inside the box's transparent or printed area. If the artwork has a frame or border, add padding so buttons stay inside it. Padding percentages come from the measured artwork.
  - Fonts use `cqw` units (the same approach as the mat) so everything scales together on phones.
- **Buttons (top to bottom):** Start · Tutorial · Rules · Turn off prompts / Turn on prompts · Reload game.
  - Same colour language as the prompt frame (plan 1) so the two feel related.
  - The Prompts button's label and a small ✓ / ✕ reflect `promptsOn`.
  - **Rules:** links to exactly `https://pokemon-arena-rules.onrender.com`, opened in a new tab (`target="_blank" rel="noreferrer"`). The in-game `RulesLink` currently uses `RULES_URL = '…/home/overview'` (`GameChrome.jsx:180`). I'll use the exact URL you gave on the start screen and leave the in-game link as it is, unless you want both pointed at the same address.
  - **Start / Tutorial:** disabled with "Loading cards…" until `registry` loads (same rule as today).
  - **Reload game:** `g.endGame()`, clear `App` UI state (drag, menu, overlay, hover, confirm, question, grid), `resetLlmBreaker`, and set `screen = 'start'`. No page reload. If you meant a real reload, replace it with `window.location.reload()`.
- Keep the title "⚡ Pokémon Arena!" only if the background art doesn't already show one. I'll check the dimensions and ask if it's unclear.
- Keyboard: Tab order follows the list, Enter activates, and the first button is focused on load.
- Music: battle music still starts only once a game begins (`useBattleMusic(!!game)`), so nothing changes.

## Existing pick screen
Unchanged except for a "← Back" button that returns to the start screen. Restyle it later if you want it to match.

## Preload
Preload the two start-screen images on mount, and the prompt image from plan 1.

## Checks
- Each button does the right thing, and the prompts label stays in sync with the left-panel button during a game.
- The layout fits at 1280×720 and in a phone-landscape viewport, and the portrait "rotate your device" notice still appears.
- Reload game from the start screen is safe with no game running.

## Files touched
`components/StartScreen.jsx` (new), `App.jsx`, `hooks/useDeckPreloader.js`, `scripts/optimizeAssets.js` (if needed), `index.css` if a shared class is useful.
