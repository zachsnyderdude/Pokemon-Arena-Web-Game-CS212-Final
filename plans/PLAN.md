# Plan: prompts, flipped mat, start screen, tutorial

Four pieces of work, in this order. Each later piece depends on the earlier ones.

| # | File | Size | What |
|---|------|------|------|
| 1 | [01-small-updates.md](01-small-updates.md) | Small | One "Prompts On/Off" button, one shared prompt style, opponent mat flipped 180° |
| 2 | [02-start-screen.md](02-start-screen.md) | Medium | Start screen with the Start / Tutorial / Rules / Prompts / Reload menu |
| 3 | [03-tutorial.md](03-tutorial.md) | Huge | 3-turn guided tutorial, scripted prompt text, "tutorial finished" overlay |
| 4 | [04-sprites-and-animations.md](04-sprites-and-animations.md) | Massive | Battle scene with Pokémon sprites, per-move animations and a move caption (planned, not built; needs your sprite files) |

Everything here is **client-only** (`client/src`, `public/assets`). The engine in `src/` and its Jest tests don't change. The engine stays the only rule authority.

## Assets (all already in `public/assets/raw/`)

| Image | Used for |
|-------|----------|
| `promptImage/pikachuInPokeball` | Background of every prompt (plan 1) |
| `startScreen/pokemonStartScreen` | Full-screen start screen background (plan 2) |
| `startScreen/startSelection` | Menu box in the middle of the start screen (plan 2) |

- Run `node scripts/optimizeAssets.js` (needs `sharp`). It turns each image into WebP under `public/assets/optimized/`. Check that the script picks up `promptImage/` and `startScreen/`. If its folder list is hard-coded, add them.
- `public/assets/optimized/**` is committed, so the deployed site has the images. `raw/` stays ignored.
- CLAUDE.md normally forbids opening image files, but you've said it's fine to search the images folder and look at these three images while building. I will look at them only for this work, to read their size and pick colours, and nothing else in the images folders.

## Shared pieces (built once, in plan 1)

- `client/src/hooks/usePrompts.js`: the single on/off setting for all prompts. It is saved in `localStorage` under `arena.prompts`, so it survives closing the tab.
- `client/src/components/PromptFrame.jsx`: the one visual wrapper (image, dim layer, stroke, radius, close button) used by every prompt.

## Open questions

Each has a default, so I can proceed if you don't answer.

1. **What "all prompts" covers.** Default: phase tips, "you can't do that" pop-ups and confirmation dialogs go away. When prompts are off, confirmations auto-confirm, so a click or drag acts immediately. Not removed: the card questions (e.g. "Pay 1 AP to use Rocky Helmet?", "Which card do you keep?") and the Umbreon Synchronize question. They are real game choices, not hints. Skipping them would change play.
2. **"Reload game."** Default: reset to a clean start. That means abandoning any game in progress, clearing the LLM failure breaker, and returning to the start screen. The page is not reloaded. Say so if you meant a literal browser reload.
3. **Tutorial matchup.** Default: you are Pikachu, the opponent is Gengar, and the opponent is the Offline Bot. That avoids spending LLM requests and keeps the tutorial predictable.
4. **"Keep it in their browser history."** I read this as `localStorage`, which persists across visits. Browser history entries don't hold settings.
5. **Prompts during the tutorial.** Default: always on, even if you turned them off, since the tutorial is made of prompts. Your saved setting is not changed unless you tick the box on the finish screen.

## Verification (after each piece)

- `cd client && npm run lint && npm run build`
- `npm test` at the repo root, to confirm the engine is untouched.
- Manual run with `cd client && npm run dev`, using the **Offline Bot** toggle. Details are in each plan file.
- Check at desktop size and in a phone-landscape viewport. The layout must stay the same scaled-down desktop layout (CLAUDE.md "Mobile").
