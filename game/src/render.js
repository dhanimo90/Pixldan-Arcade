// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop colour.
//
// The 2.5D look comes from the perspective neon grid receding to a horizon, the table's raised
// elements drawn as 3D blocks with lit top faces and dark side faces, and the ball and flippers
// casting soft shadows while the ball floats above the table.
//
// PERSPECTIVE (drawing only — the simulation keeps its flat rectangle, so world.js is
// untouched): the table is drawn as a trapezoid, far edge narrower and near edge wider, with
// glowing neon side walls. Every field element is drawn through projX/depthScale, so nothing
// floats outside the trapezoid.
//
// MOVING NEON (cheap on purpose): everything below is a sine oscillation or a rotation of
// state.time — no per-frame allocation, no new gradients per frame. The portal spiral rotates
// and cycles colour, bumpers and rails pulse and shift hue, the floor grid drifts slowly, the
// ball leaves a fading light trail, and hits flash bright rings.

import {
  BALL, BUMPER, FIELD, FLIPPER, FONT, LANE, LANES, MAX_BALLS, PALETTE, PORTAL, RAILS,
  SLINGS, TABLE, TARGET,
} from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 780, top: 150, line: 36, bottom: 76 };
const HORIZON_Y = 150;
const VP_X = FIELD.width / 2;

// Perspective projection (drawing only): how wide the table reads at a given logical y.
// Far (top) edge narrower, near (bottom) edge wider. Elements also grow toward the viewer
// through depthScale, so the ball is bigger and brighter near the flippers.
const PERSP_TOP = 0.78;    // width factor at the table's far edge
const PERSP_BOTTOM = 1.18; // width factor at the table's near edge
function perspT(y) {
  return Math.min(1, Math.max(0, (y - TABLE.y) / TABLE.height));
}
function projX(x, y) {
  const t = perspT(y);
  const f = PERSP_TOP + (PERSP_BOTTOM - PERSP_TOP) * t;
  return VP_X + (x - VP_X) * f;
}
function depthScale(y) {
  return 0.8 + 0.35 * perspT(y);
}

/** Colours the portal and bumpers cycle through, one step every ~1.5 s. */
const NEON_CYCLE = ['#22d3ee', '#e879f9', '#c084fc', '#facc15', '#4ade80'];
/** Per-bumper phase so they pulse out of step with each other. */
const BUMPER_PHASE = [0, 2.1, 4.2];

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * factor));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * factor));
  const b = Math.min(255, Math.round((n & 255) * factor));
  return `rgb(${r},${g},${b})`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, ratio: 1 };
  const scoreLabel = cachedLabel('SCORE ');
  const tableLabel = cachedLabel('TABLE ');
  const finalLabel = cachedLabel('SCORE ');
  const bestLabel = cachedLabel('BEST ');

  // Fixed star field: positions from a hash of the index, so the sky never flickers.
  const stars = [];
  for (let i = 0; i < 120; i += 1) {
    const h = (i * 2654435761) >>> 0;
    stars.push({ x: (h % 1280), y: (h >> 9) % 420, r: 1 + ((h >> 17) % 2), tw: (h >> 21) % 100 });
  }

  // Fixed skyline silhouette along the horizon: building widths/heights from a hash of
  // the index, so the city never flickers. A few windows are lit.
  const skyline = [];
  {
    let x = -12;
    let i = 0;
    while (x < FIELD.width + 48) {
      const h = (i * 7919 + 13) >>> 0;
      const w = 34 + (h % 42);
      const ht = 14 + ((h >> 5) % 36);
      const windows = [];
      const count = 1 + ((h >> 9) % 4);
      for (let k = 0; k < count; k += 1) {
        const wh = (h >> (11 + k * 3)) >>> 0;
        windows.push({
          dx: 6 + (wh % Math.max(6, w - 12)),
          dy: 5 + ((wh >> 4) % Math.max(1, ht - 11)),
          gold: (wh >> 8) % 2 === 0,
        });
      }
      skyline.push({ x, w, h: ht, windows });
      x += w + 5 + ((h >> 13) % 16);
      i += 1;
    }
  }

  function cachedLabel(prefix) {
    let value = -1;
    let text = '';
    return function label(next) {
      if (next !== value) {
        value = next;
        text = prefix + next;
      }
      return text;
    };
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.ratio = ratio;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, glow) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    if (glow) {
      context.shadowColor = glow;
      context.shadowBlur = 14;
    }
    context.fillText(value, x, y);
    context.shadowBlur = 0;
  }

  function drawBackground(time) {
    const grad = context.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.55, PALETTE.horizon);
    grad.addColorStop(1, PALETTE.skyBottom);
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);

    for (const star of stars) {
      const a = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + star.tw));
      context.globalAlpha = a * 0.8;
      context.fillStyle = '#e9d5ff';
      context.fillRect(star.x, star.y, star.r, star.r);
    }
    context.globalAlpha = 1;

    // City skyline silhouette on the horizon, a few windows lit.
    for (const b of skyline) {
      context.fillStyle = '#08040f';
      context.fillRect(b.x, HORIZON_Y - b.h, b.w, b.h);
      for (const win of b.windows) {
        context.fillStyle = win.gold ? PALETTE.gold : PALETTE.cyan;
        context.globalAlpha = 0.85;
        context.fillRect(b.x + win.dx, HORIZON_Y - b.h + win.dy, 3, 4);
      }
      context.globalAlpha = 1;
    }

    // Glowing horizon band.
    context.globalAlpha = 0.14;
    context.fillStyle = PALETTE.magenta;
    context.fillRect(0, HORIZON_Y - 5, FIELD.width, 10);
    context.globalAlpha = 0.1;
    context.fillStyle = PALETTE.cyan;
    context.fillRect(0, HORIZON_Y + 3, FIELD.width, 5);
    context.globalAlpha = 1;

    // Perspective grid on the floor, drifting toward the viewer: the horizontal lines
    // slide down by (time * 10) px. Denser and brighter — cyan radials, alternating
    // cyan/magenta horizontals.
    context.strokeStyle = PALETTE.grid;
    context.lineWidth = 1.5;
    for (let i = -12; i <= 12; i += 1) {
      const x = VP_X + i * 90;
      context.globalAlpha = 0.5;
      context.beginPath();
      context.moveTo(x, FIELD.height);
      context.lineTo(VP_X + i * 14, HORIZON_Y);
      context.stroke();
    }
    const drift = (time * 10) % 46;
    let y = HORIZON_Y + drift;
    for (let i = 0; i < 16; i += 1) {
      y += 14 + i * 9;
      if (y > FIELD.height) break;
      context.globalAlpha = Math.min(0.6, 0.22 + i * 0.03);
      context.strokeStyle = i % 2 === 0 ? PALETTE.grid : PALETTE.magenta;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(FIELD.width, y);
      context.stroke();
    }
    context.globalAlpha = 1;

    context.strokeStyle = PALETTE.grid;
    context.globalAlpha = 0.6;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, HORIZON_Y);
    context.lineTo(FIELD.width, HORIZON_Y);
    context.stroke();
    context.globalAlpha = 1;
  }

  function drawTable(state, time) {
    const t = TABLE;
    // Table panel, as a trapezoid: far edge narrower, near edge wider.
    const tlX = projX(t.x, t.y);
    const trX = projX(t.x + t.width, t.y);
    const brX = projX(t.x + t.width, t.y + t.height);
    const blX = projX(t.x, t.y + t.height);
    context.fillStyle = PALETTE.table;
    context.beginPath();
    context.moveTo(tlX, t.y);
    context.lineTo(trX, t.y);
    context.lineTo(brX, t.y + t.height);
    context.lineTo(blX, t.y + t.height);
    context.closePath();
    context.fill();
    // Front wall (the table's thickness) below the near edge.
    context.fillStyle = '#0d0618';
    context.beginPath();
    context.moveTo(blX, t.y + t.height);
    context.lineTo(brX, t.y + t.height);
    context.lineTo(brX, FIELD.height);
    context.lineTo(blX, FIELD.height);
    context.closePath();
    context.fill();
    // Neon side walls: cyan on the left, magenta on the right, pulsing.
    const pulseL = 0.6 + 0.3 * Math.sin(time * 2);
    const pulseR = 0.6 + 0.3 * Math.sin(time * 2 + 2.1);
    context.lineCap = 'round';
    context.shadowBlur = 14;
    context.globalAlpha = pulseL;
    context.strokeStyle = PALETTE.cyan;
    context.shadowColor = PALETTE.cyan;
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(tlX, t.y);
    context.lineTo(blX, t.y + t.height);
    context.stroke();
    context.globalAlpha = pulseR;
    context.strokeStyle = PALETTE.magenta;
    context.shadowColor = PALETTE.magenta;
    context.beginPath();
    context.moveTo(trX, t.y);
    context.lineTo(brX, t.y + t.height);
    context.stroke();
    // Top edge, violet.
    context.globalAlpha = 0.8;
    context.strokeStyle = PALETTE.purple;
    context.shadowColor = PALETTE.purple;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(tlX, t.y);
    context.lineTo(trX, t.y);
    context.stroke();
    // Front bottom edge, split cyan/magenta.
    context.shadowBlur = 10;
    context.globalAlpha = 0.7;
    context.strokeStyle = PALETTE.cyan;
    context.shadowColor = PALETTE.cyan;
    context.beginPath();
    context.moveTo(blX, FIELD.height - 1);
    context.lineTo(VP_X, FIELD.height - 1);
    context.stroke();
    context.strokeStyle = PALETTE.magenta;
    context.shadowColor = PALETTE.magenta;
    context.beginPath();
    context.moveTo(VP_X, FIELD.height - 1);
    context.lineTo(brX, FIELD.height - 1);
    context.stroke();
    context.globalAlpha = 1;
    context.shadowBlur = 0;
    // Inner lane divider (plunger lane on the right) with a pulsing neon edge.
    const pulse = 0.45 + 0.3 * Math.sin(time * 2);
    context.strokeStyle = PALETTE.cyan;
    context.globalAlpha = pulse;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(projX(t.x + t.width - TABLE.laneWidth, 140), 140);
    context.lineTo(projX(t.x + t.width - TABLE.laneWidth, t.y + t.height), t.y + t.height);
    context.stroke();
    context.globalAlpha = 1;
    // Faint compressed grid inside the table, drifting with the floor.
    context.strokeStyle = PALETTE.tableLine;
    context.globalAlpha = 0.5;
    context.lineWidth = 1;
    const drift = (time * 7) % 46;
    for (let y = t.y + 40 + drift; y < t.y + t.height; y += 46) {
      context.beginPath();
      context.moveTo(projX(t.x, y), y);
      context.lineTo(projX(t.x + t.width - TABLE.laneWidth, y), y);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  function drawLanes(state, time) {
    for (let i = 0; i < state.lanes.length; i += 1) {
      const lane = state.lanes[i];
      const y = LANE.top;
      const h = LANE.bottom - LANE.top;
      const ds = depthScale(y + h / 2);
      const w = LANE.width * ds;
      const x = projX(lane.x, y + h / 2) - w / 2;
      const lx = projX(lane.x, y + h - 12);
      // Slot.
      context.fillStyle = 'rgba(13,6,24,0.8)';
      context.fillRect(x, y, w, h);
      context.strokeStyle = lane.lit ? PALETTE.green : PALETTE.tableEdge;
      context.lineWidth = 2;
      context.strokeRect(x, y, w, h);
      // The letter, bright when lit, dim and pulsing slowly when not.
      if (lane.lit) {
        context.shadowColor = PALETTE.green;
        context.shadowBlur = 16;
        text(LANES[i].letter, lx, y + h - 12, 30, PALETTE.green, 'center');
        context.shadowBlur = 0;
      } else {
        // Unlit letters stay bright enough to read through the middle bumper's halo.
        context.globalAlpha = 0.75 + 0.2 * Math.sin(time * 2 + i * 1.7);
        text(LANES[i].letter, lx, y + h - 12, 30, PALETTE.text, 'center');
        context.globalAlpha = 1;
      }
      if (lane.flash > 0) {
        context.globalAlpha = lane.flash * 0.8;
        context.fillStyle = PALETTE.green;
        context.fillRect(x, y, w, h);
        context.globalAlpha = 1;
      }
    }
  }

  function drawTargets(state, time) {
    for (const target of state.targets) {
      const ds = depthScale(TARGET.y);
      const w = TARGET.width * ds;
      const h = TARGET.height * ds;
      const cx = projX(target.x, TARGET.y);
      const x = cx - w / 2;
      const y = TARGET.y - h / 2;
      const d = 8 * ds;
      const s = 5 * ds;
      if (target.down) {
        // Dropped: dark and sunk into the table.
        context.fillStyle = '#2a1a4a';
        context.fillRect(x, y + 6 * ds, w, h - 6 * ds);
        continue;
      }
      // Top face.
      context.fillStyle = PALETTE.targetTop;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + w, y);
      context.lineTo(x + w + s, y - d);
      context.lineTo(x + s, y - d);
      context.closePath();
      context.fill();
      // Side face.
      context.fillStyle = PALETTE.targetSide;
      context.beginPath();
      context.moveTo(x + w, y);
      context.lineTo(x + w + s, y - d);
      context.lineTo(x + w + s, y + h - d);
      context.lineTo(x + w, y + h);
      context.closePath();
      context.fill();
      // Front face with a pulsing gold edge.
      context.fillStyle = PALETTE.target;
      context.fillRect(x, y, w, h);
      context.strokeStyle = PALETTE.gold;
      context.globalAlpha = 0.5 + 0.4 * Math.sin(time * 3 + target.x * 0.05);
      context.lineWidth = 2;
      context.strokeRect(x + 1, y + 1, w - 2, h - 2);
      context.globalAlpha = 1;
      if (target.flash > 0) {
        context.globalAlpha = target.flash;
        context.fillStyle = '#ffffff';
        context.fillRect(x, y, w, h);
        context.globalAlpha = 1;
        context.strokeStyle = '#ffffff';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(cx, TARGET.y, (26 + (1 - target.flash) * 26) * ds, 0, Math.PI * 2);
        context.stroke();
      }
    }
  }

  /** Fixed saturated colours per bumper, like the concept: cyan, magenta, gold. */
  const BUMPER_COLORS = ['#22d3ee', '#e879f9', '#facc15'];

  function drawBumpers(state, time) {
    for (let i = 0; i < state.bumpers.length; i += 1) {
      const bumper = state.bumpers[i];
      const bx = projX(bumper.x, bumper.y);
      const by = bumper.y;
      const ds = depthScale(by);
      const r = BUMPER.radius * ds;
      const color = BUMPER_COLORS[i % BUMPER_COLORS.length];
      // Big saturated glow halos, pulsing — each bumper out of step with the others.
      const glow = 0.55 + 0.35 * Math.sin(time * 3 + BUMPER_PHASE[i]);
      context.fillStyle = color;
      context.globalAlpha = glow * 0.3;
      context.beginPath();
      context.arc(bx, by, r + 30, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = glow * 0.55;
      context.beginPath();
      context.arc(bx, by, r + 16, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
      // 3D cylinder: dark side, lit top, bright cap in the bumper's own colour.
      context.fillStyle = shade(color, 0.45);
      context.beginPath();
      context.ellipse(bx, by + 8 * ds, r, r * 0.55, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = shade(color, 0.85);
      context.beginPath();
      context.arc(bx, by, r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = color;
      context.beginPath();
      context.arc(bx, by, r - 7 * ds, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(bx - 6 * ds, by - 7 * ds, 5 * ds, 0, Math.PI * 2);
      context.fill();
      // Hit flash: an expanding bright ring.
      if (bumper.flash > 0) {
        context.globalAlpha = bumper.flash;
        context.strokeStyle = '#ffffff';
        context.lineWidth = 4;
        context.beginPath();
        context.arc(bx, by, r + (1 - bumper.flash) * 34, 0, Math.PI * 2);
        context.stroke();
        context.globalAlpha = 1;
      }
    }
  }

  function drawSlings(state, time) {
    for (let i = 0; i < state.slings.length; i += 1) {
      const sling = state.slings[i];
      const sx = projX(sling.x, sling.y);
      const sy = sling.y;
      const sr = sling.radius * depthScale(sy);
      const pulse = 0.5 + 0.35 * Math.sin(time * 2.5 + i * 2.4);
      // Glow halo, then the kicker itself.
      context.globalAlpha = pulse * 0.5;
      context.fillStyle = PALETTE.cyan;
      context.beginPath();
      context.arc(sx, sy, sr + 12, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = pulse;
      context.fillStyle = PALETTE.cyan;
      context.beginPath();
      context.arc(sx, sy, sr, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
      context.fillStyle = '#0e7490';
      context.beginPath();
      context.arc(sx, sy, sr - 6 * depthScale(sy), 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#a5f3fc';
      context.beginPath();
      context.arc(sx, sy, sr - 12 * depthScale(sy), 0, Math.PI * 2);
      context.fill();
      if (sling.flash > 0) {
        context.globalAlpha = sling.flash;
        context.strokeStyle = '#ffffff';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(sx, sy, sr + (1 - sling.flash) * 22, 0, Math.PI * 2);
        context.stroke();
        context.globalAlpha = 1;
      }
    }
  }

  function drawPortal(state, time) {
    const p = PORTAL;
    const px = projX(p.x, p.y);
    const py = p.y;
    // Visual radius ~2x the logical one: the vortex dominates the table centre.
    const R = 60 * depthScale(py);
    const lit = state.portal.lit;
    // Colour cycles slowly through the neon set; lit portal spins faster and glows harder.
    const cycle = NEON_CYCLE[Math.floor(time * 0.8) % NEON_CYCLE.length];
    const spin = time * (lit ? 5 : 2.2);
    const glow = (lit ? 0.7 : 0.45) + 0.3 * Math.sin(time * 4);
    // Wide glow halo, layered so it reads as light rather than a flat disc.
    context.fillStyle = cycle;
    context.globalAlpha = glow * 0.3;
    context.beginPath();
    context.arc(px, py, R + 34, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = glow * 0.5;
    context.beginPath();
    context.arc(px, py, R + 18, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    // Dark vortex disc the spiral winds into.
    context.fillStyle = 'rgba(16,4,36,0.9)';
    context.beginPath();
    context.arc(px, py, R, 0, Math.PI * 2);
    context.fill();
    // Rotating spiral: two counter-rotating sets of arms winding into the centre,
    // colour cycling, so the swirl reads even in a still frame.
    context.lineCap = 'round';
    for (let i = 0; i < 5; i += 1) {
      const r = R - 6 - i * 9;
      if (r <= 6) break;
      const a0 = spin + i * 1.26;
      context.strokeStyle = i % 2 === 0 ? cycle : '#f3e8ff';
      context.globalAlpha = 0.95 - i * 0.14;
      context.lineWidth = i === 0 ? 8 : 6;
      context.beginPath();
      context.arc(px, py, r, a0, a0 + 2.4);
      context.stroke();
      const b0 = -spin * 0.7 + i * 1.9;
      context.strokeStyle = i % 2 === 0 ? '#f3e8ff' : cycle;
      context.globalAlpha = 0.6 - i * 0.09;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(px, py, r - 4.5, b0, b0 + 1.6);
      context.stroke();
    }
    context.globalAlpha = 1;
    // Bright rim around the vortex disc.
    context.globalAlpha = 0.85;
    context.strokeStyle = cycle;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(px, py, R, 0, Math.PI * 2);
    context.stroke();
    context.globalAlpha = 1;
    // Pulsing core.
    const core = 8 + 3 * Math.sin(time * 4);
    context.fillStyle = PALETTE.portalCore;
    context.shadowColor = cycle;
    context.shadowBlur = 24;
    context.beginPath();
    context.arc(px, py, core, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    if (lit) {
      text('PORTAL LIT', px, py - R - 14, 15, PALETTE.gold, 'center', PALETTE.gold);
    }
    if (state.portal.flash > 0) {
      context.globalAlpha = state.portal.flash;
      context.strokeStyle = '#ffffff';
      context.lineWidth = 4;
      context.beginPath();
      context.arc(px, py, R + (1 - state.portal.flash) * 40, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;
    }
  }

  function drawRails(state, time) {
    for (let i = 0; i < RAILS.length; i += 1) {
      const rail = RAILS[i];
      const x1 = projX(rail.x1, rail.y1);
      const y1 = rail.y1;
      const x2 = projX(rail.x2, rail.y2);
      const y2 = rail.y2;
      // Cyan on the left, magenta on the right.
      const color = i < 2 ? PALETTE.cyan : PALETTE.magenta;
      const pulse = 0.55 + 0.3 * Math.sin(time * 2 + i * 1.3);
      // Soft under-glow, then the bright core line.
      context.strokeStyle = color;
      context.globalAlpha = pulse * 0.35;
      context.lineWidth = 12;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
      context.globalAlpha = pulse;
      context.lineWidth = 6;
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
      context.globalAlpha = 1;
    }
  }

  function drawFlipper(f) {
    const ds = depthScale(f.pivot.y);
    const px = projX(f.pivot.x, f.pivot.y);
    const py = f.pivot.y;
    const tipLogicalX = f.pivot.x + Math.cos(f.angle) * FLIPPER.length;
    const tipLogicalY = f.pivot.y + Math.sin(f.angle) * FLIPPER.length;
    const tipX = projX(tipLogicalX, tipLogicalY);
    const tipY = tipLogicalY;
    const nx = -Math.sin(f.angle);
    const ny = Math.cos(f.angle);
    const d = 7 * ds;
    // Floor shadow.
    context.fillStyle = 'rgba(0,0,0,0.45)';
    context.beginPath();
    context.ellipse((px + tipX) / 2, (py + tipY) / 2 + 12 * ds, (FLIPPER.length * ds) / 2, 6 * ds, 0, 0, Math.PI * 2);
    context.fill();
    // Top face (offset up for depth).
    context.fillStyle = PALETTE.flipperTop;
    context.beginPath();
    context.moveTo(px + nx * d, py + ny * d - 6 * ds);
    context.lineTo(tipX + nx * d, tipY + ny * d - 6 * ds);
    context.lineTo(tipX, tipY - 6 * ds);
    context.lineTo(px, py - 6 * ds);
    context.closePath();
    context.fill();
    // Front face.
    context.strokeStyle = PALETTE.flipper;
    context.lineWidth = FLIPPER.radius * 2 * ds;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(px, py);
    context.lineTo(tipX, tipY);
    context.stroke();
    // Neon core.
    context.strokeStyle = '#ecfeff';
    context.lineWidth = 4 * ds;
    context.beginPath();
    context.moveTo(px, py);
    context.lineTo(tipX, tipY);
    context.stroke();
    // Pivot cap.
    context.fillStyle = PALETTE.flipperTop;
    context.beginPath();
    context.arc(px, py, 8 * ds, 0, Math.PI * 2);
    context.fill();
  }

  function drawBall(ball) {
    const ds = depthScale(ball.y);
    const r = 13 * ds; // drawn bigger than the logical radius so it pops like the concept's metal ball
    const bx = projX(ball.x, ball.y);
    const by = ball.y;
    // Light trail: fading circles along the recorded path, newest brightest.
    const n = ball.trailCount;
    for (let i = 0; i < n; i += 1) {
      const idx = (ball.trailIndex - 1 - i + ball.trail.length) % ball.trail.length;
      const pos = ball.trail[idx];
      const frac = 1 - i / n;
      context.globalAlpha = frac * 0.35;
      context.fillStyle = PALETTE.ballGlow;
      context.beginPath();
      context.arc(projX(pos.x, pos.y), pos.y, r * (0.4 + 0.6 * frac), 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    // Floor shadow, then the ball floating above it.
    context.fillStyle = 'rgba(0,0,0,0.5)';
    context.beginPath();
    context.ellipse(bx, by + 22 * ds, r * 1.15, r * 0.45, 0, 0, Math.PI * 2);
    context.fill();
    // Bright metal ball: glowing body, crisp rim, white specular highlight.
    context.fillStyle = PALETTE.ballGlow;
    context.shadowColor = PALETTE.ballGlow;
    context.shadowBlur = 22;
    context.beginPath();
    context.arc(bx, by, r, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = 'rgba(255,255,255,0.9)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(bx, by, r, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(bx - r * 0.32, by - r * 0.32, r * 0.32, 0, Math.PI * 2);
    context.fill();
  }

  function drawField(state, time) {
    drawBackground(time);
    drawTable(state, time);
    drawLanes(state, time);
    drawTargets(state, time);
    drawBumpers(state, time);
    drawSlings(state, time);
    drawPortal(state, time);
    drawRails(state, time);
    for (const p of state.particles) {
      if (!p.active) continue;
      context.globalAlpha = Math.max(0, p.life / p.maxLife);
      context.fillStyle = p.color;
      const ps = p.size * depthScale(p.y);
      context.fillRect(projX(p.x, p.y) - ps / 2, p.y - ps / 2, ps, ps);
    }
    context.globalAlpha = 1;
    drawFlipper(state.flippers.left);
    drawFlipper(state.flippers.right);
    for (const ball of state.balls) {
      if (ball.active) drawBall(ball);
    }
  }

  function drawHud(state) {
    context.textBaseline = 'alphabetic';
    text(scoreLabel(state.score), FIELD.width / 2, 46, 34, PALETTE.text, 'center', PALETTE.cyan);
    text(tableLabel(state.table), 24, 46, 26, PALETTE.text, 'left');
    // Balls remaining, top right corner, as little balls.
    const label = 'BALLS';
    context.font = `bold 22px ${FONT}`;
    context.fillStyle = PALETTE.text;
    context.textAlign = 'right';
    const iconR = 9;
    const gap = 8;
    context.fillText(label, FIELD.width - 24 - MAX_BALLS * (iconR * 2 + gap) - 4, 44);
    let x = FIELD.width - 24 - (MAX_BALLS - 1) * (iconR * 2 + gap) - iconR;
    for (let i = 0; i < MAX_BALLS; i += 1) {
      context.fillStyle = i < state.ballsLeft ? PALETTE.ballGlow : 'rgba(148,163,184,0.25)';
      context.beginPath();
      context.arc(x, 38, iconR, 0, Math.PI * 2);
      context.fill();
      x += iconR * 2 + gap;
    }
    // Combo under the score.
    if (state.combo >= 2) {
      text(`COMBO x${state.combo}`, FIELD.width / 2, 76, 20, PALETTE.gold, 'center', PALETTE.gold);
    }
    // Banners.
    if (state.tableBannerTimer > 0) {
      text(`TABLE ${state.table}!`, FIELD.width / 2, 400, 52, PALETTE.gold, 'center', PALETTE.gold);
    } else if (state.extraBannerTimer > 0) {
      text('EXTRA BALL! PORTAL LIT!', FIELD.width / 2, 400, 40, PALETTE.green, 'center', PALETTE.green);
    }
  }

  function drawPanel(title, subtitle, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(13,6,24,0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 3;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 46, PALETTE.text, 'center', PALETTE.magenta);
    if (subtitle) text(subtitle, FIELD.width / 2, y + 118, 24, PALETTE.cyan, 'center', PALETTE.cyan);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 23, PALETTE.gold, 'center');
  }

  const TITLE_LINES = [
    'Z / X flip the flippers. Space launches.',
    'Bumpers 100 - targets 500 - portal 1000.',
    'Light R-I-F-T for an extra ball.',
    'P pauses, M mutes.',
    '',
  ];
  const PAUSED_LINES = ['The rift waits for you.'];
  const OVER_LINES = ['', '', '', ''];

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const shakeX = state.shake > 0 ? Math.sin(state.time * 61) * state.shake * 0.5 : 0;
    const shakeY = state.shake > 0 ? Math.cos(state.time * 53) * state.shake * 0.5 : 0;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + shakeX * view.scale, view.y + shakeY * view.scale);
    drawField(state, state.time);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[4] = bestLabel(best);
      drawPanel('PIXLDAN ARCADE', 'RIFT PINBALL', TITLE_LINES, 'Click or press Space to start');
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', null, PAUSED_LINES, 'Press P to resume');
    else if (screen === SCREEN_OVER) {
      OVER_LINES[0] = finalLabel(state.score);
      OVER_LINES[1] = bestLabel(best);
      OVER_LINES[2] = tableLabel(state.table);
      OVER_LINES[3] = `Bumpers ${state.bumpersHit} · Best combo x${state.bestCombo}`;
      drawPanel('GAME OVER', null, OVER_LINES, 'Press Space or click to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    /** Client-x to field-x (accounts for letterboxing and devicePixelRatio). */
    toField(clientX) {
      return (clientX * view.ratio - view.x) / view.scale;
    },
    /** Client-x to a left/right half for mouse flippers. */
    half(clientX) {
      return (clientX * view.ratio - view.x) / view.scale < FIELD.width / 2 ? 'left' : 'right';
    },
  };
}
