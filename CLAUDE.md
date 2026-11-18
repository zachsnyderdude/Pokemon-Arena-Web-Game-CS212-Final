CRITICAL RULE: Never read, inspect, or list image files (.png, .jpg, .webp), audio files, package-lock.json, or node_modules.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Pokémon Arena! — a web adaptation of a tabletop 1v1 card battle game (Charizard, Gengar, Pikachu, Umbreon). The rules source of truth is `SPECS.md` (numbered sections 1–10: setup, deck/mat, economy, turn phases, stats, combat, leveling, status effects, tokens, passives); `SPECS_RULES.md` is a related rules doc. Source files cite the SPECS sections they implement — keep behavior aligned with the specs. The README also describes a planned LLM opponent that receives game state as JSON and returns JSON actions; that is not implemented yet.

## Commands

Two separate npm projects (no workspaces):

- Root (backend engine + tests): `npm install`, `npm test` (Jest, verbose). Single file: `npx jest test/CombatEngine.test.js`; single test: `npx jest -t "name pattern"`.
- `client/` (React UI): `cd client && npm install`, then `npm run dev` (Vite), `npm run build`, `npm run lint` (oxlint).
- `scripts/optimizeAssets.js` (`node scripts/optimizeAssets.js`) converts `public/assets/raw/**` to WebP in `public/assets/optimized/**` and builds a token sprite sheet. It requires `sharp`, which is not listed in root `package.json`, so install it first.

## Architecture

**Engine (`src/`, CommonJS, no UI/IO deps)** — pure game logic, exported via `src/index.js`:
- `Constants.js` — enums/rules numbers (`Phases`, `Rules`, `Tokens`, `StatusEffects`, `Elements`, ...). Change rule values here, not inline.
- `GameState` — turn state machine (setup → upkeep → main → attack → defense), active/defending player, winner, combat log. Delegates damage to `CombatEngine`.
- `Player` — hand, deck, mat, EP/AP economy, and player actions; `Deck`/`Card` model the 20 attack / 12 defense / 28 item composition and reshuffle rules.
- `Pokemon` — HP, stats, leveling, passives, status effects/tokens; `StatCalculator` maps 0–6 stats to threshold bonuses; `CombatEngine` computes damage including type matchups, stat bonuses, defense, and status/token modifiers.
- Tests in `test/*.test.js` are split by SPECS topic (economy, turn state machine, passives, tokens, etc.).

**Client (`client/`, Vite + React 19 + Tailwind 4, ESM)** — currently a UI over card data, not yet wired to the engine in `src/`. `App.jsx` is the main screen; components in `components/` (PlayerMat, HandRow, Card, ResourceDial, TokenBadge, tooltips). `hooks/useCardRegistry.js` fetches and caches `/assets/cards.json` (a singleton keyed by section, looked up by camelCase card ID); `useDeckPreloader.js` preloads images.

**Assets** — `vite.config.js` sets `publicDir: '../public'`, so the root `public/assets/` (`cards.json`, `optimized/**` WebP images, `raw/**` sources) is served at `/assets/...`. `.claudeignore` excludes images, lockfiles and build output from Claude's view.

## Notes

- Root `package.json` is CommonJS; `client/package.json` is `"type": "module"` — don't mix module styles across the two.
- Git working tree shows `public/assets/optimized/**` and some client files as staged deletions; check `git status` before assuming assets exist locally.
