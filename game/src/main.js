// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over. Z / X (or the arrow keys, or a
// mouse press on either half) work the flippers; Space launches the ball; P pauses, M mutes.
//
// ?seed=N fixes the layouts. ?shot=start|play|end (with &seed=N) stages that scene instead of
// running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld, EVENT_BUMPER, EVENT_DRAIN, EVENT_EXTRA, EVENT_FLIP, EVENT_LANE,
  EVENT_MULTIBALL, EVENT_NUDGE, EVENT_OVER, EVENT_PORTAL, EVENT_SLING, EVENT_TABLE,
  EVENT_TARGET,
} from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { autopilot, stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const world = createWorld(random);
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, random);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let muted = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing. 3 balls. Table 1.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    audio.play('over');
    announce(`Game over. Score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) audio.unlock();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    return actions;
  }

  function step(confirm) {
    if (screen === SCREEN_TITLE) {
      const move = autopilot(world.state, 1, random);
      world.step(STEP, move.left, move.right, move.launch, true);
      return;
    }
    const events = world.step(STEP, input.leftHeld(), input.rightHeld(), confirm, false);
    if (events & EVENT_FLIP) audio.play('flipper');
    if (events & EVENT_BUMPER) audio.play('bumper');
    if (events & EVENT_SLING) audio.play('sling');
    if (events & EVENT_TARGET) audio.play('target');
    if (events & EVENT_LANE) audio.play('lane');
    if (events & EVENT_PORTAL) audio.play('portal');
    if (events & EVENT_MULTIBALL) audio.play('multiball');
    if (events & EVENT_NUDGE) audio.play('nudge');
    if (events & EVENT_TABLE) {
      audio.play('table');
      announce(`Table ${world.state.table}! Score ${world.state.score}.`);
    }
    if (events & EVENT_EXTRA) {
      audio.play('extra');
      announce(`Extra ball! Portal lit. Score ${world.state.score}.`);
    }
    if (events & EVENT_DRAIN) {
      audio.play('drain');
      announce(world.state.ballsLeft === 1 ? 'Ball lost. 1 ball left.' : `Ball lost. ${world.state.ballsLeft} balls left.`);
    }
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = handleActions();
    const confirm = (actions & ACTION_CONFIRM) !== 0;
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(confirm && screen === SCREEN_PLAY);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    audio.musicStep();
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the ball drop unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Pixldan Arcade Rift Pinball. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
