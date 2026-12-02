// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward
// from a fresh world for a fixed number of steps, steered by a simple autopilot, so the frame
// is what a short game really looks like and the same seed always gives the same frame.
//
// The autopilot is shared with main.js (title-screen attract mode): launch a ball waiting in
// the plunger lane, and flip a flipper when a ball is falling toward it on that side.
import { STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 24;
const END_LIMIT_SECONDS = 600;

/**
 * Steer the flippers for one step. Returns { left, right, launch }.
 * `skill` 1 is a sharp player, 0 is a distracted one: the flip is delayed by
 * (1 - skill) seconds of ball travel, so the end scene's pilot is caught out.
 */
export function autopilot(state, skill, random) {
  let launch = false;
  for (const ball of state.balls) {
    if (ball.active && ball.inLane && ball.vy === 0) launch = true;
  }
  let left = false;
  let right = false;
  const delay = (1 - skill) * 0.12;
  for (const ball of state.balls) {
    if (!ball.active || ball.inLane) continue;
    if (ball.vy <= 0) continue;
    // Flip when the ball will reach the flipper line soon, on that side.
    const timeToFlipper = (636 - ball.y) / Math.max(1, ball.vy);
    if (timeToFlipper < 0 || timeToFlipper > 0.22 + delay) continue;
    if (ball.x < 640) left = true;
    else right = true;
  }
  return { left, right, launch };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the best score to show.
 */
export function stageShot(name, world, random) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    // Attract mode: the ball plays itself, scores nothing, drains never end the run.
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      const move = autopilot(world.state, 1, random);
      world.step(STEP, move.left, move.right, move.launch, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const skill = 0.95;
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  for (let index = 0; index < limit / STEP; index += 1) {
    // The end scene plays well for 30 s (a real score, bumpers lit), then the flippers stop
    // — a distracted player — so the run really ends in a game over.
    const move = name === 'end' && index * STEP > 30
      ? { left: false, right: false, launch: false }
      : autopilot(world.state, skill, random);
    const events = world.step(STEP, move.left, move.right, move.launch, false);
    if (events & EVENT_OVER) break;
    if (name === 'play' && world.state.score >= 1500) break;
  }
  const over = world.state.ballsLeft === 0;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
