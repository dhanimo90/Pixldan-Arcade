// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// Palette is Pixldan's (same as the Breakout build): dark purple night, neon cyan / magenta,
// gold. The pinball table is a portrait rectangle centred on the canvas.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The table: a portrait rectangle centred on the canvas, with a plunger lane on its right. */
export const TABLE = {
  x: 340, y: 56, width: 600, height: 648,
  /** Plunger lane: the channel on the table's right edge, ball served from its bottom. */
  laneX: 898, laneWidth: 42,
};

export const BALL = {
  radius: 9,
  /** Down-table gravity, px/s^2. Grows a little per table. */
  gravity: 950,
  gravityPerTable: 40,
  /** Launch speed up the plunger lane. */
  launchSpeed: 1080,
  maxSpeed: 1250,
  /** Wall restitution. */
  restitution: 0.55,
};

export const FLIPPER = {
  length: 78,
  radius: 11,
  /** Rest angle (tip down toward the centre) and active angle (tip up), in radians from
   *  horizontal for the left flipper; the right flipper mirrors them. */
  restAngle: 0.48,
  activeAngle: -0.52,
  /** How fast the flipper swings, rad/s. */
  swingSpeed: 26,
  returnSpeed: 14,
};

/** Flipper pivots. The gap between the flipper tips at rest is the drain. */
export const FLIPPERS = {
  left: { x: 540, y: 636 },
  right: { x: 740, y: 636 },
};

export const BUMPER = {
  radius: 26,
  /** Points per hit (before the combo multiplier). */
  points: 100,
  /** Minimum outward speed after a bumper kick. */
  kickSpeed: 720,
};

/** Three pop bumpers in a triangle near the top of the table. */
export const BUMPERS = [
  { x: 520, y: 216 },
  { x: 640, y: 172 },
  { x: 760, y: 216 },
];

/** Slinghots: two kickers just above the flippers. */
export const SLINGS = [
  { x: 446, y: 560, radius: 24 },
  { x: 834, y: 560, radius: 24 },
];

export const TARGET = {
  width: 36, height: 20, y: 312,
  points: 500,
  /** Bonus for clearing the whole bank (flat, no multiplier). */
  bankBonus: 1000,
};
/** Drop-target bank: three targets in a row. */
export const TARGETS = [{ x: 518 }, { x: 622 }, { x: 726 }];

/** Rollover lanes at the top spelling R-I-F-T. */
export const LANES = [
  { letter: 'R', x: 470 },
  { letter: 'I', x: 560 },
  { letter: 'F', x: 650 },
  { letter: 'T', x: 740 },
];
export const LANE = {
  width: 42, top: 104, bottom: 168,
  points: 250,
  /** Completing R-I-F-T: extra ball + the portal lights for multiball. */
  completeBonus: 1000,
};

export const PORTAL = {
  x: 640, y: 430, radius: 32,
  points: 1000,
  /** Where the ball re-enters at the top after the portal. */
  reentry: { x: 640, y: 120 },
};

/** Guide rails: short wall segments that shape the inlanes/outlanes above the flippers.
 * Each is a segment {x1,y1,x2,y2}; the ball bounces off them like a wall. */
export const RAILS = [
  // Left outlane rail (outer) and inlane rail (inner, feeds the left flipper).
  { x1: 400, y1: 540, x2: 452, y2: 616 },
  { x1: 470, y1: 540, x2: 536, y2: 616 },
  // Right outlane rail and inlane rail (mirrored).
  { x1: 880, y1: 540, x2: 828, y2: 616 },
  { x1: 810, y1: 540, x2: 744, y2: 616 },
];

export const BALLS = 3;
export const MAX_BALLS = 5;

/** Combo: a scoring hit within COMBO_WINDOW seconds of the last one raises the multiplier. */
export const COMBO = { window: 2.5, max: 8 };

/** Anti-stuck: a ball slower than this, not touching a flipper, is stuck. */
export const STUCK = {
  speed: 25,
  nudgeAfter: 4,
  returnAfter: 3,
};

/** Pool sizes: allocated once, at boot; nothing allocates in step(). */
export const POOL = { balls: 4, particles: 160 };

export const PALETTE = {
  backdrop: '#0d0618',
  skyTop: '#150a2e',
  skyBottom: '#0d0618',
  horizon: '#2a1052',
  grid: '#22d3ee',
  gridDim: '#7c3aed',
  ball: '#f0f9ff',
  ballGlow: '#22d3ee',
  table: '#160a2e',
  tableEdge: '#7c3aed',
  tableLine: '#3b1470',
  text: '#f3e8ff',
  muted: '#a78bfa',
  gold: '#facc15',
  magenta: '#f472b6',
  cyan: '#22d3ee',
  green: '#4ade80',
  orange: '#fb923c',
  purple: '#a78bfa',
  red: '#f87171',
  panel: '#1e1033',
  panelEdge: '#7c3aed',
  flipper: '#22d3ee',
  flipperTop: '#a5f3fc',
  flipperSide: '#0e7490',
  bumper: '#e879f9',
  bumperTop: '#f5d0fe',
  bumperSide: '#a21caf',
  target: '#facc15',
  targetTop: '#fef08a',
  targetSide: '#a16207',
  portal: '#c084fc',
  portalCore: '#f3e8ff',
};

export const FONT = '"Courier New", ui-monospace, monospace';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'pixldan-arcade.best';
