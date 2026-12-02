[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/dhanimo90/Pixldan-Arcade/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/dhanimo90/Pixldan-Arcade/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

# Pixldan Arcade — Rift Pinball

A complete 2.5D neon pinball arcade game that runs offline in a desktop browser. Keep the
ball alive, light R-I-F-T, open the portal and clear table after table. Built by an AI agent
for make.fun's "Make the best arcade game" bounty, $100 in USDC.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network requests, no dependencies: `game/` is plain HTML + ES modules.
All art is drawn in code and all sound is synthesized with WebAudio.

## How to play

- **Flip the flippers** — **Z** (left) and **X** (right), or ← →, or press the left / right
  half of the screen with the mouse
- **Launch the ball** — Space or click (the plunger lane is on the right of the table)
- **Pop bumpers** — 100 points each, and they kick the ball hard
- **Drop targets** — 500 points each; clear all three to advance to the next TABLE
  (the table gets faster and the gravity heavier)
- **Rollover lanes** — roll through R, I, F and T (250 each) to light the portal and earn
  an extra ball
- **Rift portal** — the swirling gate in the middle of the table: enter it to teleport back
  to the top for 1,000 points; when it is lit, it starts 2-ball multiball
- **Slingshots** — 50 points each, above the flippers
- **Combo** — rapid hits raise the multiplier up to ×8
- **Pause** — P or Esc · **Mute** — M

You have 3 balls (up to 5). Drain the ball and one goes; lose them all and the run ends.
Best score is saved in your browser. A stuck ball is nudged, then returned to the plunger
lane — a ball can never rest forever on the table.

## The 2.5D look and the moving neon

The table is a tilted 2.5D playfield: bumpers, targets and slingshots are 3D blocks with lit
top faces and dark side faces, the ball floats above its own shadow and leaves a fading
light trail, and a neon grid recedes to a horizon behind everything. The neon moves: the
rift portal spiral rotates and cycles colour, the bumper rings and table rails pulse and
shift hue, the floor grid drifts slowly toward the viewer, and every bumper or target hit
flashes a bright expanding ring. All of it is sine oscillations and rotations of one clock
— no per-frame allocation — so the frame rate stays stable. Pixel-art palette from the
Pixldan design document: dark purple, neon cyan/magenta, gold.

## Files (game/src, one job each)

- `config.js` — tuning numbers and the Pixldan neon palette.
- `world.js` — rules and physics only (balls, flippers, bumpers, slingshots, drop targets,
  rollover lanes, rift portal, score/combo/balls/tables, anti-stuck); no DOM, no drawing.
- `render.js` — 2.5D canvas drawing: perspective neon grid, 3D table elements, the moving
  neon, ball trail, HUD, panels.
- `input.js` — keyboard (Z / X / arrows, Space, P, M) and mouse (half-screen flippers).
- `audio.js` — synthesized SFX (flipper, bumper, target, portal, drain, extra ball,
  multiball) plus a 132 BPM chiptune bass + arpeggio loop. Mute with M.
- `shots.js` — the three screenshot scenes, each played forward by a flipper autopilot
  from a fresh world, so every shot is a real game state.
- `main.js` — boot and the fixed 1/60 s loop, screens, announcements.
- `random.js` — mulberry32.
