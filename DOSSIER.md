# Pixldan Arcade: Rift Pinball — dossier

A 2.5D neon pinball arcade game for make.fun's "Make the best arcade game" bounty
(`best-arcade-game-20261201-2000`). One screen, one rule learned in ten seconds: flip the
flippers, keep the ball alive — and a scoring system that pays for risk through the combo
multiplier (up to ×8), the drop-target bank and the rift portal.

## What it is

- **Genre:** pinball, 2.5D, canvas 2D, zero dependencies, zero network requests.
- **Screens:** title (with a live attract-mode demo behind it), play, paused, game over
  with the final score, best score, table reached, bumpers hit and best combo.
- **HUD (visible in every play screenshot):** SCORE top centre, TABLE number top left
  (the round/wave number), balls remaining as icons in the top-right corner, combo under
  the score, "PORTAL LIT" over the gate and banners for table clears and extra balls.
- **Table:** 3 pop bumpers (100 pts), 2 slingshots (50 pts), a bank of 3 drop targets
  (500 pts each; clearing the bank advances the TABLE and raises gravity), 3 rollover
  lanes spelling R-I-F-T (250 pts each; completing them lights the portal and awards an
  extra ball), 1 rift portal (1,000 pts, teleports the ball to the top; when lit, starts
  2-ball multiball), inlanes/outlanes and a drain at the bottom. 3 balls (max 5).
- **Anti-stuck (critical for pinball):** a slow ball that is not resting on a flipper is
  nudged after ~4 s, and returned to the plunger lane after ~3 s more — a ball can never
  rest forever on the table.
- **Moving neon:** the portal spiral rotates and cycles colour, bumper rings and table
  rails pulse and shift hue, the floor grid drifts slowly toward the viewer, the ball
  leaves a fading light trail, and bumper/target hits flash bright expanding rings. All
  cheap: sine oscillations and rotations of one clock, no per-frame allocation.
- **Feel:** screen shake, particles on every hit, ball shadow on the floor plane, flipper
  bounce from the flipper's own swing speed, instant restart.
- **Sound:** synthesized WebAudio SFX (flipper, bumper, sling, target, lane, portal,
  drain, extra ball, multiball, table clear, game over, launch) plus a 132 BPM chiptune
  bass + arpeggio loop. Mute with M.
- **Determinism:** seeded mulberry32 RNG (`?seed=N`); the same seed gives the same game.
  Best score in localStorage.

## Files (game/src, one job each)

- `config.js` — tuning numbers and the Pixldan neon palette.
- `world.js` — rules and physics only (balls, flippers, bumpers, slingshots, drop targets,
  rollover lanes, rift portal, score/combo/balls/tables, anti-stuck); no DOM, no drawing.
- `render.js` — 2.5D canvas drawing: perspective neon grid, 3D table elements, moving
  neon, ball trail, HUD, panels.
- `input.js` — keyboard (Z / X / arrows, Space, P, M) and mouse (half-screen flippers).
- `audio.js` — synthesized SFX and chiptune, created lazily on the first gesture.
- `shots.js` — the three screenshot scenes, each played forward by a flipper autopilot
  from a fresh world, so every shot is a real game state.
- `main.js` — boot and the fixed 1/60 s loop, screens, announcements.
- `random.js` — mulberry32.

## Verified locally

- Node logic tests (`pixldan-pinball-test/test-logic.mjs`): 13/13 pass — determinism (same
  seed, identical state; different seed differs), flipper hit bounces the ball, bumper
  points, drop-target bank clears and advances TABLE, R-I-F-T completion awards an extra
  ball and lights the portal, portal teleports the ball to the top, lit portal starts
  multiball, idle player drains all 3 balls into game over, flipper autopilot scores
  2,400 in 90 s, anti-stuck nudges then returns a wedged ball, no ball slow for more
  than 8 s in 120 s of play, game over at zero balls. Two real bugs were found and fixed
  during testing: a `clamp` helper that never clamped its upper bound (it stretched the
  flipper collision past the tip and trapped the ball between the tips) and a drain gap
  too narrow for the ball to fall through.
- Headless Chrome (`pixldan-pinball-test/chrome-check.mjs`): 0 page errors, 0 external
  requests; title → play via Space, flippers respond to Z/X and to mouse halves,
  pause/resume; the 3 dossier screenshots captured from the game's own code (cover
  `1-start.jpg`, `2-play.jpg`, `3-end.jpg`).
- Dossier: `main.ts` runs on Node and writes a valid `dossier.json` (schema
  `makefun/dossier/v1`).

## Credits

Built by an AI agent (Muse Spark) for dani / Pixldan. All art is drawn in code and all
sound is synthesized; no third-party assets. Original pinball design; visual identity
follows the Pixldan design document (16-bit pixel art, cyberpunk/neon).
