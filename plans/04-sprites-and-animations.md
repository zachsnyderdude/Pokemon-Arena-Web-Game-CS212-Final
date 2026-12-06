# 04. Battle scene: sprites, move animations, move caption

A small "wild encounter" battle scene in the top-right free space. It shows both Pokémon as sprites, animates each move they use, and keeps a caption under the scene ("Pikachu used Thunderbolt!") until the next move is used.

The engine does not change. The scene only *watches* what the engine already did (CLAUDE.md: the UI stays thin).

## 0. What I need from you (assets)

I can't download or extract game assets, so the sprite and scene images have to come from you. Drop them in these folders, like the other images. I'll optimise them with `sharp`.

```
public/assets/raw/battleScene/
  wildBattleBackground.png      the X & Y wild-encounter scene (grass field, two platforms), 16:9 or close
public/assets/raw/sprites/
  charizard/front.(gif|webp|png)   charizard/back.(…)
  gengar/front…    gengar/back…
  pikachu/front…   pikachu/back…
  umbreon/front…   umbreon/back…
  (optional) <pokemon>/fallback-gen5-front / -back   (see §3)
```

- You are at the bottom-left of the scene (back sprite), and the opponent at the top-right (front sprite), like a wild encounter. So I need a **front** and a **back** sprite for each of the 4 Pokémon.
- Pokémon X & Y use 3D models, not 2D sprites. Common X & Y "sprites" are rendered captures, usually animated GIFs or WebPs. An animated file gives me the idle loop. A static PNG works too, and I animate it with code.
- Transparent backgrounds, please. One consistent height per Pokémon, so Charizard looks bigger than Pikachu.
- I'll check each file's size and look at it before using it (you've allowed viewing images for this work).

## 1. Where it goes

- **Position:** top-right of the board, in the free space of the opponent row. Before building I'll measure the free rectangle with `getBoundingClientRect()` at 1280×720. The scene must not cover the Rules link, the opponent label, the opponent's hand or the mat. It's drawn at 16:9, with a width taken from that free rectangle.
- **Look:** the scene background image, a 3–4 px stroke with a rounded radius, in the same yellow and glow as the prompts so everything matches.
- **Caption:** directly under the scene, in a dark rounded strip with white text. It shows the last move used and stays until another move replaces it. On an empty game it reads "Battle begins!".
- It scales with the board (`cqw` units, like the mats) and stays in the same scaled layout on phones. The scene is `pointer-events-none` except for the caption area, so it never blocks a card click.
- Prompts and overlays keep their current z-index and cover the scene.

## 2. When an animation plays

New hook `hooks/useBattleScene.js`, fed by `useGame`:

1. `useGame` wraps `game.dispatch` for **both** players (your actions and the opponent loop) and, after the engine accepts `ATTACK` or `DEFEND`, pushes an event: `{ id, side: 'player'|'opponent', pokemonId, moveId, moveName, kind: 'attack'|'defense', damage? }`. `NO_DEFENSE`, `SKIP_ATTACK` and everything else are ignored. Damage and block are read from the engine's own result or from the HP change, not computed again.
2. Events go in a queue. Each has a duration of about 1.0–1.8 s depending on its choreography. When the next event arrives while one is still playing, it waits. If more than 2 are waiting, older ones are skipped, so the scene never lags behind the game.
3. The game is **never blocked** by an animation. The opponent still takes its 1.5 s turn, and you can keep playing.
4. At the *start* of an event: the caption switches to "<Pokémon> used <Move>!" and the animation plays. The caption stays after the animation ends.
5. After an attack lands, the target plays a "hit" reaction (flash and recoil, bigger for big damage, a small "block" shield flash if it defended). When a Pokémon faints (HP 0), it slides down and fades, and the winner does a small hop.
6. The scene also respects `prefers-reduced-motion`: sprites stay still and only the caption changes.

## 3. Animations: what's realistic

The goal is that each move looks like it does in the games. Honest limits:

- Real X & Y move animations are 3D model animations plus particle effects, and I don't have frame data for them. I'll build each move's motion from a **fixed set of choreographies** (below), using CSS/Web Animations transforms on the sprite and small effect layers (fire, bolts, shadow orbs, claw slashes), chosen to match what each move does in the games. For example Quick Attack is a fast dash that leaves afterimages, Thunderbolt is a bolt drawn from the attacker to the target, and Shadow Ball is a growing purple orb that is thrown.
- If you supply **animated** sprites (GIFs/WebPs), the idle motion in them plays as-is. The move motions are layered on top.
- Your fallback rule: where X & Y has no suitable version of a sprite or move, use another mainline game with a similar look. The closest match to X & Y is the **Gen 5 (Black/White) animated 2D sprites**, which exist as front and back animated files. I'll use those only if you supply them (the `fallback-gen5-*` files above), and `moveAnimations.js` has a per-Pokémon switch for which set to use.

### Choreography library (`data/moveAnimations.js`)

Each move id maps to `{ choreo, element, ... }`. Elements pick the effect colours. There are about 100 move ids; this is the draft grouping (every move in `cards.json` is covered, and the file will be checked against `cards.json` by a small script so none is missing).

| Choreography | What the sprite / effect does | Moves (draft) |
|---|---|---|
| `lunge` | Sprite dashes to the target, hits, and returns; hit flash | tackle, takeDown, headbutt, scratch, quickAttack (with afterimages), voltTackle (electric cloak), wildCharge, gigaImpact (bigger charge, screen shake), flameCharge (fire trail), nuzzle, playRough, psychoShift |
| `slash` | Short forward step and claw / tail arc over the target | dragonClaw, shadowClaw, ironTail (metal tail swing), poisonJab, shadowPunch, hex, lick, bite, crunch (jaw clamp), knockOff, throatChop, foulPlay, spark |
| `projectile` | Wind-up, then an elemental ball or stream travels to the target | ember, fireBlast, flamethrower, heatWave, hurricane, shadowBall, sludgeBomb, sludgeWave, acidSpray, darkPulse, electroBall, chargeBeam, thunderbolt (bolt strike), voltSwitch, round, sonicBoom, swift (stars), spitUp, toxic, razorWind, snarl, hyperVoice (sound rings), airCutter, airSlash, dragonPulse |
| `beam` | Charge glow, then a wide beam across the scene, screen shake | hyperBeam, blastBurn, overheat |
| `flyBy` | Sprite leaves the frame and strikes from above or the side | fly, aerialAce, agility (speed lines), fireSpin (flame vortex around the target) |
| `statusCast` | Sprite glows or pulses in an aura, with an effect on the target when it is an enemy debuff | confuseRay, curse, hypnosis, spite, taunt, umbreonTaunt, torment, willOWisp, perishSong, toxicSpikes, thunderWave, charm, growl, leer, scaryFace |
| `selfBuff` | Sprite flashes with rising particles in its own element colour | nastyPlot, calmMind, charge, doubleTeam (splits into copies), defenseCurl, lightScreen, electricTerrain, moonlight, refresh |
| `copy` | Sprite shimmers, then performs the copied move's choreography | copyCat |

Defense moves that only block ("Defend", with damage reduced) additionally play a **brace**: a quick sprite crouch and a shield flash when the hit lands.

I'll list every move the games actually use differently (for instance Quick Attack, Thunderbolt and Hyper Beam) and tune those first, then the rest.

## 4. Files

New:
- `components/BattleScene.jsx`: scene, stroke, caption, sprite layers, effect layers.
- `components/SpriteActor.jsx`: one sprite, with the choreographies as Web Animations.
- `hooks/useBattleScene.js`: event queue and current animation and caption state.
- `data/moveAnimations.js`: move id → choreography, element and colours.
- `data/spriteManifest.js`: sprite file paths per Pokémon (front/back, size, optional fallback set).
- `scripts/checkMoveAnimations.js`: confirms every move id in `cards.json` has an entry.

Changed:
- `hooks/useGame.js`: wraps `dispatch` to emit move events (player and opponent).
- `App.jsx`: places `<BattleScene>` in the top-right free space; resets it on new game and Reload game; shows it in the tutorial too.
- `hooks/useDeckPreloader.js`: preloads the scene and sprites.
- `scripts/optimizeAssets.js` only if it does not already handle GIF/WebP animation. `sharp` needs `animated: true` or animated files are copied as they are.

## 5. Build order

1. Measure the free space and place a static scene (background, stroke, caption, static sprites).
2. Move events from `useGame` plus the caption.
3. The choreography engine with `lunge`, `projectile` and the hit reaction, tested on Pikachu's Tackle and Thunderbolt.
4. The remaining choreographies, then the move table for all four Pokémon.
5. Faint and win animations, reduced-motion mode, mobile check.

## 6. Checks

- `cd client && npm run lint && npm run build`, and root `npm test` (engine untouched).
- Play a full game against the Offline Bot. Every attack and defense shows the right caption, the animation plays on the right Pokémon, and the caption stays until the next move.
- Mirror match (e.g. Charizard against Charizard): the two sprites are still told apart by position.
- The scene never overlaps the Rules link, hand or mat, and no card is blocked from clicks.
- The tutorial and the start-screen flow still work.

## Open questions

1. Can you provide the assets in §0 (scene background plus front and back sprites for each of the 4 Pokémon)? Animated or static?
2. Are Gen 5 animated sprites fine as the fallback look, only where X & Y has none?
3. Should the caption also mention damage or block ("… used Thunderbolt! (5 damage)")? Default: no, just the move.
4. Default: moves of **both** attack and defense types appear in the caption, and the scene keeps playing during the opponent's turn.
