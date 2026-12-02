// The game's rules and state, with no drawing and no browser in it: the ball, the flippers,
// bumpers, slingshots, drop targets, rollover lanes, the rift portal, score, combo, balls and
// tables. step() advances one fixed step and returns what happened as bit flags, so the caller
// can react without the world knowing about screens or sound. Nothing here allocates after
// createWorld returns; every pool is filled once, at boot.
//
// Physics notes: the playfield is the table rectangle minus the plunger lane (right wall at
// x = TABLE.x + TABLE.width - TABLE.laneWidth). The ball in the plunger lane is clamped to the
// lane until it reaches the top, where it is handed off into the playfield (the launch curve).

import {
  BALL, BALLS, BUMPER, BUMPERS, COMBO, FIELD, FLIPPER, FLIPPERS, LANE, LANES, MAX_BALLS,
  POOL, PORTAL, RAILS, SLINGS, STUCK, TABLE, TARGET, TARGETS,
} from './config.js';

export const EVENT_BUMPER = 1;
export const EVENT_SLING = 2;
export const EVENT_TARGET = 4;
export const EVENT_LANE = 8;
export const EVENT_PORTAL = 16;
export const EVENT_DRAIN = 32;
export const EVENT_OVER = 64;
export const EVENT_LAUNCH = 128;
export const EVENT_TABLE = 256;
export const EVENT_EXTRA = 512;
export const EVENT_NUDGE = 1024;
export const EVENT_MULTIBALL = 2048;
export const EVENT_FLIP = 4096;

/** Playfield walls (the plunger lane is outside them, on the right). */
const WALL = {
  left: TABLE.x,
  right: TABLE.x + TABLE.width - TABLE.laneWidth,
  top: TABLE.y,
  bottom: TABLE.y + TABLE.height,
};
const LANE_CENTRE = TABLE.laneX + TABLE.laneWidth / 2;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Closest point on segment (x1,y1)-(x2,y2) to (x,y). */
function closestOnSegment(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((x - x1) * dx + (y - y1) * dy) / len2;
  t = clamp(t, 0, 1);
  return { x: x1 + t * dx, y: y1 + t * dy, t };
}

export function createWorld(random) {
  const balls = [];
  for (let i = 0; i < POOL.balls; i += 1) {
    // Trail: a fixed ring buffer of past positions, drawn as a fading light trail.
    const trail = [];
    for (let j = 0; j < 12; j += 1) trail.push({ x: 0, y: 0 });
    balls.push({
      active: false, inLane: false, x: 0, y: 0, vx: 0, vy: 0, r: BALL.radius,
      trail, trailIndex: 0, trailCount: 0,
      slowTime: 0, nudged: false, touchingFlipper: false, portalCooldown: 0,
    });
  }
  const particles = [];
  for (let i = 0; i < POOL.particles; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, color: '#ffffff', size: 3 });
  }

  const bumpers = BUMPERS.map((b) => ({ x: b.x, y: b.y, flash: 0 }));
  const slings = SLINGS.map((s) => ({ x: s.x, y: s.y, radius: s.radius, flash: 0 }));
  const targets = TARGETS.map((t) => ({ x: t.x, down: false, flash: 0 }));
  const lanes = LANES.map((l) => ({ letter: l.letter, x: l.x, lit: false, flash: 0 }));

  const flippers = {
    left: { pivot: FLIPPERS.left, angle: FLIPPER.restAngle, omega: 0, held: false },
    right: { pivot: FLIPPERS.right, angle: -FLIPPER.restAngle + Math.PI, omega: 0, held: false },
  };

  const state = {
    balls, particles, bumpers, slings, targets, lanes, flippers,
    portal: { lit: false, flash: 0 },
    score: 0, combo: 0, comboTimer: 0, bestCombo: 0,
    ballsLeft: BALLS, table: 1,
    bumpersHit: 0, targetsHit: 0, portalsHit: 0, lanesHit: 0,
    elapsed: 0, time: 0, shake: 0, tableBannerTimer: 0, extraBannerTimer: 0,
  };

  function freeBall() {
    for (const ball of balls) if (!ball.active) return ball;
    return null;
  }
  function freeParticle() {
    for (const particle of particles) if (!particle.active) return particle;
    return null;
  }

  function spawnParticles(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const p = freeParticle();
      if (!p) return;
      const angle = random() * Math.PI * 2;
      const v = (0.3 + random() * 0.7) * speed;
      p.active = true;
      p.x = x; p.y = y;
      p.vx = Math.cos(angle) * v; p.vy = Math.sin(angle) * v - speed * 0.25;
      p.maxLife = 0.35 + random() * 0.45; p.life = p.maxLife;
      p.color = color; p.size = 2 + random() * 3;
    }
  }

  function gravity() {
    return BALL.gravity + BALL.gravityPerTable * (state.table - 1);
  }

  /** Add points with the combo multiplier; returns the points added. */
  function addScore(base) {
    const mult = Math.max(1, state.combo);
    const points = base * mult;
    state.score += points;
    return points;
  }

  /** A scoring hit: raise the combo (within the window) and bank the points. */
  function hit(base) {
    if (state.comboTimer > 0) state.combo = Math.min(COMBO.max, state.combo + 1);
    else state.combo = 1;
    if (state.combo > state.bestCombo) state.bestCombo = state.combo;
    state.comboTimer = COMBO.window;
    return addScore(base);
  }

  /** Serve a ball in the plunger lane, waiting for launch. */
  function serveBall() {
    const ball = freeBall();
    if (!ball) return null;
    ball.active = true;
    ball.inLane = true;
    ball.x = LANE_CENTRE;
    ball.y = WALL.bottom - ball.r - 2;
    ball.vx = 0; ball.vy = 0;
    ball.slowTime = 0; ball.nudged = false; ball.portalCooldown = 0;
    ball.trailCount = 0; ball.trailIndex = 0;
    return ball;
  }

  function reset() {
    for (const ball of balls) ball.active = false;
    for (const p of particles) p.active = false;
    for (const b of bumpers) b.flash = 0;
    for (const s of slings) s.flash = 0;
    for (const t of targets) { t.down = false; t.flash = 0; }
    for (const l of lanes) { l.lit = false; l.flash = 0; }
    state.portal.lit = false; state.portal.flash = 0;
    state.score = 0; state.combo = 0; state.comboTimer = 0; state.bestCombo = 0;
    state.ballsLeft = BALLS; state.table = 1;
    state.bumpersHit = 0; state.targetsHit = 0; state.portalsHit = 0; state.lanesHit = 0;
    state.elapsed = 0; state.shake = 0; state.tableBannerTimer = 0; state.extraBannerTimer = 0;
    flippers.left.angle = FLIPPER.restAngle; flippers.left.omega = 0;
    flippers.right.angle = -FLIPPER.restAngle + Math.PI; flippers.right.omega = 0;
    serveBall();
  }

  function flipperTip(f) {
    return { x: f.pivot.x + Math.cos(f.angle) * FLIPPER.length, y: f.pivot.y + Math.sin(f.angle) * FLIPPER.length };
  }

  /** Move one flipper toward its target angle; returns its angular velocity. */
  function updateFlipper(f, held, dt) {
    const rest = f === flippers.left ? FLIPPER.restAngle : -FLIPPER.restAngle + Math.PI;
    const active = f === flippers.left ? FLIPPER.activeAngle : -FLIPPER.activeAngle + Math.PI;
    const target = held ? active : rest;
    const speed = held ? FLIPPER.swingSpeed : FLIPPER.returnSpeed;
    const before = f.angle;
    const diff = target - f.angle;
    const step = clamp(diff, -speed * dt, speed * dt);
    f.angle = before + step;
    f.omega = step / dt;
    f.held = held;
  }

  /** Circle vs flipper segment: bounce the ball off the moving flipper. */
  function collideFlipper(ball, f) {
    const tip = flipperTip(f);
    const c = closestOnSegment(ball.x, ball.y, f.pivot.x, f.pivot.y, tip.x, tip.y);
    const dx = ball.x - c.x;
    const dy = ball.y - c.y;
    const dist = Math.hypot(dx, dy);
    const minDist = ball.r + FLIPPER.radius;
    if (dist >= minDist || dist === 0) return false;
    const nx = dx / dist;
    const ny = dy / dist;
    // Surface velocity at the contact point from the flipper's rotation.
    const rx = c.x - f.pivot.x;
    const ry = c.y - f.pivot.y;
    const svx = -f.omega * ry;
    const svy = f.omega * rx;
    const rvx = ball.vx - svx;
    const rvy = ball.vy - svy;
    const vn = rvx * nx + rvy * ny;
    ball.x += nx * (minDist - dist);
    ball.y += ny * (minDist - dist);
    if (vn < 0) {
      const e = 0.45;
      ball.vx -= (1 + e) * vn * nx;
      ball.vy -= (1 + e) * vn * ny;
      // A swinging flipper adds its own speed on top of the bounce.
      if (Math.abs(f.omega) > 4) {
        ball.vx += svx * 0.35;
        ball.vy += svy * 0.35;
      }
    }
    ball.touchingFlipper = true;
    return true;
  }

  /** Circle vs wall segment: bounce with restitution. */
  function collideRail(ball, rail) {
    const c = closestOnSegment(ball.x, ball.y, rail.x1, rail.y1, rail.x2, rail.y2);
    const dx = ball.x - c.x;
    const dy = ball.y - c.y;
    const dist = Math.hypot(dx, dy);
    if (dist >= ball.r || dist === 0) return false;
    const nx = dx / dist;
    const ny = dy / dist;
    ball.x += nx * (ball.r - dist);
    ball.y += ny * (ball.r - dist);
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= (1 + BALL.restitution) * vn * nx;
      ball.vy -= (1 + BALL.restitution) * vn * ny;
    }
    return true;
  }

  function loseBall(ball) {
    ball.active = false;
    state.combo = 0; state.comboTimer = 0;
    spawnParticles(ball.x, WALL.bottom - 10, '#f87171', 12, 300);
    if (balls.some((b) => b.active)) return EVENT_DRAIN;
    state.ballsLeft -= 1;
    for (const l of lanes) { l.lit = false; l.flash = 0; }
    state.portal.lit = false;
    if (state.ballsLeft <= 0) return EVENT_DRAIN | EVENT_OVER;
    serveBall();
    return EVENT_DRAIN;
  }

  /**
   * One fixed step. `left`/`right` are held flipper states, `launch` fires the plunger,
   * `harmless` is the title screen's attract mode: the ball bounces and scores nothing, and a
   * drained ball is simply served again.
   */
  function step(dt, left, right, launch, harmless) {
    let events = 0;
    state.time += dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 30);
    if (state.comboTimer > 0) {
      state.comboTimer = Math.max(0, state.comboTimer - dt);
      if (state.comboTimer === 0) state.combo = 0;
    }
    if (state.tableBannerTimer > 0) state.tableBannerTimer -= dt;
    if (state.extraBannerTimer > 0) state.extraBannerTimer -= dt;
    for (const b of bumpers) if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 3);
    for (const s of slings) if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 3);
    for (const t of targets) if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 3);
    for (const l of lanes) if (l.flash > 0) l.flash = Math.max(0, l.flash - dt * 3);
    if (state.portal.flash > 0) state.portal.flash = Math.max(0, state.portal.flash - dt * 2);

    updateFlipper(flippers.left, left, dt);
    updateFlipper(flippers.right, right, dt);

    if (!harmless) state.elapsed += dt;

    for (const ball of balls) {
      if (!ball.active) continue;
      ball.touchingFlipper = false;
      if (ball.portalCooldown > 0) ball.portalCooldown -= dt;

      // Plunger lane: clamped to the lane, launched upward; at the top it curves into the
      // table. The ball stays a lane ball until the hand-off, so the playfield walls below
      // never touch it.
      if (ball.inLane) {
        ball.x = LANE_CENTRE;
        if (launch && ball.vy === 0) {
          ball.vy = -BALL.launchSpeed;
          events |= EVENT_LAUNCH;
        }
        ball.vy += gravity() * dt;
        ball.y += ball.vy * dt;
        if (ball.y > WALL.bottom - ball.r) { ball.y = WALL.bottom - ball.r; ball.vy = 0; }
        if (ball.y <= 140 && ball.vy < 0) {
          // Launch curve: hand the ball into the top of the playfield, heading left-down.
          ball.x = 880; ball.y = 135;
          ball.vx = -380; ball.vy = 140;
          ball.inLane = false;
        }
        continue;
      }

      const prevY = ball.y;
      ball.vy += gravity() * dt;
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > BALL.maxSpeed) {
        ball.vx *= BALL.maxSpeed / speed;
        ball.vy *= BALL.maxSpeed / speed;
      }
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      // Record the light trail (ring buffer, no allocation).
      ball.trail[ball.trailIndex].x = ball.x;
      ball.trail[ball.trailIndex].y = ball.y;
      ball.trailIndex = (ball.trailIndex + 1) % ball.trail.length;
      if (ball.trailCount < ball.trail.length) ball.trailCount += 1;

      // Walls (playfield only; the lane is outside the right wall).
      if (ball.x - ball.r < WALL.left) { ball.x = WALL.left + ball.r; ball.vx = Math.abs(ball.vx) * BALL.restitution; }
      if (ball.x + ball.r > WALL.right) { ball.x = WALL.right - ball.r; ball.vx = -Math.abs(ball.vx) * BALL.restitution; }
      if (ball.y - ball.r < WALL.top) { ball.y = WALL.top + ball.r; ball.vy = Math.abs(ball.vy) * BALL.restitution; }

      for (const rail of RAILS) collideRail(ball, rail);

      // Flippers.
      if (collideFlipper(ball, flippers.left)) events |= EVENT_FLIP;
      if (collideFlipper(ball, flippers.right)) events |= EVENT_FLIP;

      // Bumpers: kick the ball away, flash, score.
      for (const bumper of bumpers) {
        const dx = ball.x - bumper.x;
        const dy = ball.y - bumper.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= ball.r + BUMPER.radius || dist === 0) continue;
        const nx = dx / dist;
        const ny = dy / dist;
        ball.x = bumper.x + nx * (ball.r + BUMPER.radius + 0.5);
        ball.y = bumper.y + ny * (ball.r + BUMPER.radius + 0.5);
        const sp = Math.max(BUMPER.kickSpeed, Math.hypot(ball.vx, ball.vy) * 0.95);
        ball.vx = nx * sp;
        ball.vy = ny * sp;
        bumper.flash = 1;
        state.shake = Math.min(8, state.shake + 2);
        spawnParticles(bumper.x, bumper.y, '#e879f9', 10, 280);
        if (!harmless) {
          state.bumpersHit += 1;
          hit(BUMPER.points);
          events |= EVENT_BUMPER;
        }
      }

      // Slingshots: kick the ball up and away.
      for (const sling of slings) {
        const dx = ball.x - sling.x;
        const dy = ball.y - sling.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= ball.r + sling.radius || dist === 0) continue;
        const away = ball.x < 640 ? -1 : 1;
        ball.vx = away * 420;
        ball.vy = -520;
        ball.x = sling.x + away * (ball.r + sling.radius + 0.5);
        sling.flash = 1;
        spawnParticles(sling.x, sling.y, '#22d3ee', 8, 240);
        if (!harmless) {
          hit(50);
          events |= EVENT_SLING;
        }
      }

      // Drop targets: a hit drops the target; clearing the bank advances the table.
      for (const target of targets) {
        if (target.down) continue;
        const tx = target.x - TARGET.width / 2;
        const ty = TARGET.y - TARGET.height / 2;
        if (ball.x + ball.r < tx || ball.x - ball.r > tx + TARGET.width
          || ball.y + ball.r < ty || ball.y - ball.r > ty + TARGET.height) continue;
        target.down = true;
        target.flash = 1;
        ball.vy = -Math.abs(ball.vy) * 0.9;
        spawnParticles(target.x, TARGET.y, '#facc15', 12, 300);
        state.shake = Math.min(8, state.shake + 2);
        if (!harmless) {
          state.targetsHit += 1;
          hit(TARGET.points);
          events |= EVENT_TARGET;
          if (targets.every((t) => t.down)) {
            state.table += 1;
            state.score += TARGET.bankBonus;
            state.tableBannerTimer = 2;
            for (const t of targets) { t.down = false; t.flash = 0; }
            events |= EVENT_TABLE;
          }
        }
      }

      // Rollover lanes: crossing the lane line downward lights the letter.
      if (ball.vy > 0 && prevY < 136 && ball.y >= 136) {
        for (const lane of lanes) {
          if (lane.lit) continue;
          if (Math.abs(ball.x - lane.x) > LANE.width / 2) continue;
          lane.lit = true;
          lane.flash = 1;
          state.lanesHit += 1;
          spawnParticles(lane.x, 136, '#4ade80', 8, 220);
          if (!harmless) {
            hit(LANE.points);
            events |= EVENT_LANE;
            if (lanes.every((l) => l.lit)) {
              state.ballsLeft = Math.min(MAX_BALLS, state.ballsLeft + 1);
              state.score += LANE.completeBonus;
              state.portal.lit = true;
              state.extraBannerTimer = 2.5;
              events |= EVENT_EXTRA;
            }
          }
          break;
        }
      }

      // Rift portal: teleport to the top; when lit, also start multiball.
      {
        const dx = ball.x - PORTAL.x;
        const dy = ball.y - PORTAL.y;
        const dist = Math.hypot(dx, dy);
        if (dist < PORTAL.radius + ball.r && ball.portalCooldown <= 0) {
          ball.x = PORTAL.reentry.x + (random() - 0.5) * 40;
          ball.y = PORTAL.reentry.y;
          ball.vx = (random() - 0.5) * 200;
          ball.vy = 120;
          ball.portalCooldown = 1;
          state.portal.flash = 1;
          state.shake = Math.min(10, state.shake + 3);
          spawnParticles(PORTAL.x, PORTAL.y, '#c084fc', 24, 420);
          if (!harmless) {
            state.portalsHit += 1;
            hit(PORTAL.points);
            events |= EVENT_PORTAL;
            if (state.portal.lit) {
              state.portal.lit = false;
              const extra = freeBall();
              if (extra) {
                extra.active = true;
                extra.inLane = false;
                extra.x = PORTAL.reentry.x;
                extra.y = 90;
                extra.vx = (random() - 0.5) * 300;
                extra.vy = 160;
                extra.slowTime = 0; extra.nudged = false; extra.portalCooldown = 1;
                extra.trailCount = 0; extra.trailIndex = 0;
                events |= EVENT_MULTIBALL;
              }
            }
          }
        }
      }

      // Anti-stuck: a slow ball that is not resting on a flipper gets a nudge, then a return
      // to the plunger lane. A ball can never rest forever on the table.
      {
        const sp = Math.hypot(ball.vx, ball.vy);
        if (sp < STUCK.speed && !ball.touchingFlipper) {
          ball.slowTime += dt;
          if (ball.slowTime > STUCK.nudgeAfter && !ball.nudged) {
            ball.vx += (random() - 0.5) * 360;
            ball.vy -= 260;
            ball.nudged = true;
            ball.slowTime = 0;
            events |= EVENT_NUDGE;
          } else if (ball.slowTime > STUCK.returnAfter && ball.nudged) {
            ball.x = LANE_CENTRE;
            ball.y = WALL.bottom - ball.r - 2;
            ball.vx = 0; ball.vy = 0;
            ball.inLane = true;
            ball.slowTime = 0; ball.nudged = false;
            events |= EVENT_NUDGE;
          }
        } else {
          ball.slowTime = 0;
          ball.nudged = false;
        }
      }

      // Drain: below the table bottom.
      if (ball.y - ball.r > WALL.bottom) {
        if (harmless) {
          serveBall();
          ball.active = false;
        } else {
          events |= loseBall(ball);
          if (events & EVENT_OVER) break;
        }
      }
    }

    // Particles drift and fade.
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
    }

    return events;
  }

  reset();
  return { state, reset, step };
}
