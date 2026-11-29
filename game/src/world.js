// Tumbleworks world: the static room (ground, walls, ceiling, platforms), the starter
// tower and props, spawning, bombs, dust, welds, wind, and the score. The physics
// engine owns the motion; this file owns what is in the room and what happens when
// things break — or get bolted together.

import { FIELD, GRAVITY, MAX_BODIES, MAX_PARTICLES, PALETTE, SPAWN } from './config.js';
import { applyImpulse, createBox, createCircle, createWeld, stepBodies, wakeBody, weldsFor } from './physics.js';

const TOWER_X = 640;
const BALL_COLORS = ['#ef476f', '#06d6a0', '#118ab2', '#ffd166', '#9b5de5'];

export function createWorld(random) {
  const world = {
    random,
    bodies: [],
    joints: [],
    particles: [],
    bombs: new Map(),
    gravitySign: 1,
    score: 0,
    best: 0,
    time: 0,
    shake: 0,
    toppled: 0,
    towerTotal: 0,
    toppledIds: new Set(),
    grabbed: null,
    grabTarget: null,
    weldPending: null,
    wind: { active: false, dx: 1, dy: 0, accel: 0 },
    impacts: 0,
    weldsMade: 0,
  };
  buildRoom(world);
  buildStarterScene(world);
  return world;
}

function buildRoom(world) {
  const statics = [
    // Ground, side walls and ceiling (the ceiling is the floor when gravity flips).
    createBox(FIELD.width / 2, FIELD.groundY + 30, FIELD.width + 80, 60, { static: true, color: PALETTE.ground, label: 'ground' }),
    createBox(-40, FIELD.height / 2, 80, FIELD.height + 80, { static: true, color: PALETTE.ground, label: 'wall' }),
    createBox(FIELD.width + 40, FIELD.height / 2, 80, FIELD.height + 80, { static: true, color: PALETTE.ground, label: 'wall' }),
    createBox(FIELD.width / 2, -30, FIELD.width + 80, 60, { static: true, color: PALETTE.ground, label: 'ceiling' }),
    // Two wooden platforms to build on.
    createBox(190, 509, 240, 18, { static: true, color: PALETTE.platform, label: 'platform' }),
    createBox(1090, 449, 240, 18, { static: true, color: PALETTE.platform, label: 'platform' }),
  ];
  world.bodies.push(...statics);
}

function jitter(world, amount) {
  return (world.random() - 0.5) * 2 * amount;
}

/** The tower the player is invited to topple: crates, planks and a wheel crown. */
function buildTower(world) {
  const groundTop = FIELD.groundY;
  const box = SPAWN.boxSize;
  const half = box / 2;
  let count = 0;
  const addBox = (x, y, angle = 0) => {
    const b = createBox(x + jitter(world, 1.5), y, box, box, {
      angle: angle + jitter(world, 0.005),
      color: count % 2 === 0 ? PALETTE.box : PALETTE.boxAlt,
      tower: true,
    });
    world.bodies.push(b);
    count += 1;
    return b;
  };
  const addPlank = (x, y, w) => {
    const p = createBox(x, y, w, SPAWN.plankHeight, {
      angle: jitter(world, 0.005),
      color: PALETTE.plank,
      tower: true,
      fric: 0.85,
    });
    world.bodies.push(p);
    count += 1;
    return p;
  };
  const rowY = (level) => groundTop - half - level * (box + SPAWN.plankHeight);
  addBox(TOWER_X - 60, rowY(0));
  addBox(TOWER_X, rowY(0));
  addBox(TOWER_X + 60, rowY(0));
  addPlank(TOWER_X, rowY(0) - half - SPAWN.plankHeight / 2, 220);
  addBox(TOWER_X - 32, rowY(1));
  addBox(TOWER_X + 32, rowY(1));
  addPlank(TOWER_X, rowY(1) - half - SPAWN.plankHeight / 2, 170);
  addBox(TOWER_X, rowY(2));
  addBox(TOWER_X, rowY(2) - box, 0.01);
  // A gold crown block on top: a box, not a ball — a ball would roll off the
  // barely-tilted top crate within seconds, all by itself.
  const crown = createBox(TOWER_X, rowY(2) - box - SPAWN.boxSize / 2 - 24, 48, 48, { color: PALETTE.wheelHub, rest: 0.2, tower: true });
  world.bodies.push(crown);
  count += 1;
  world.towerTotal = count;
  world.toppled = 0;
  world.toppledIds = new Set();
}

/** Loose props so the room never starts empty: balls, a wheel, a crate and a plank. */
function buildStarterScene(world) {
  buildTower(world);
  const ball = (x, y, color) => {
    world.bodies.push(createCircle(x, y, SPAWN.ballRadius, { color, rest: 0.55 }));
  };
  ball(150, 470, BALL_COLORS[0]);
  ball(215, 470, BALL_COLORS[1]);
  world.bodies.push(createCircle(300, FIELD.groundY - SPAWN.wheelRadius, SPAWN.wheelRadius, {
    color: PALETTE.wheel, rest: 0.35, fric: 0.9, label: 'wheel',
  }));
  world.bodies.push(createBox(1090, 412, SPAWN.boxSize, SPAWN.boxSize, { color: PALETTE.boxAlt }));
  world.bodies.push(createBox(880, FIELD.groundY - 42, SPAWN.plankWidth, SPAWN.plankHeight, {
    angle: 0.5, color: PALETTE.plank, fric: 0.85, label: 'plank',
  }));
}

export function resetWorld(world, random) {
  world.random = random;
  world.bodies = [];
  world.joints = [];
  world.particles = [];
  world.bombs = new Map();
  world.gravitySign = 1;
  world.score = 0;
  world.time = 0;
  world.shake = 0;
  world.grabbed = null;
  world.grabTarget = null;
  world.weldPending = null;
  world.wind = { active: false, dx: 1, dy: 0, accel: 0 };
  world.weldsMade = 0;
  buildRoom(world);
  buildStarterScene(world);
}

/** Remove every loose body and rebuild the starter scene (score survives). */
export function clearScene(world) {
  world.bodies = world.bodies.filter((b) => b.static);
  world.joints = [];
  world.particles = [];
  world.bombs = new Map();
  world.grabbed = null;
  world.grabTarget = null;
  world.weldPending = null;
  world.wind = { active: false, dx: 1, dy: 0, accel: 0 };
  buildStarterScene(world);
}

export function dynamicCount(world) {
  let n = 0;
  for (const b of world.bodies) if (!b.static) n += 1;
  return n;
}

function makeRoom(world) {
  if (dynamicCount(world) >= MAX_BODIES) {
    const victim = world.bodies.find((b) => !b.static && !b.tower && b !== world.grabbed);
    if (victim) removeBody(world, victim);
  }
}

export function spawnBody(world, tool, x, y) {
  makeRoom(world);
  let body = null;
  if (tool === 'ball') {
    body = createCircle(x, y, SPAWN.ballRadius, {
      color: BALL_COLORS[Math.floor(world.random() * BALL_COLORS.length)], rest: 0.55,
    });
  } else if (tool === 'box') {
    body = createBox(x, y, SPAWN.boxSize, SPAWN.boxSize, {
      angle: jitter(world, 0.1), color: world.random() < 0.5 ? PALETTE.box : PALETTE.boxAlt,
    });
  } else if (tool === 'plank') {
    body = createBox(x, y, SPAWN.plankWidth, SPAWN.plankHeight, {
      angle: jitter(world, 0.25), color: PALETTE.plank, fric: 0.85, label: 'plank',
    });
  } else if (tool === 'wheel') {
    body = createCircle(x, y, SPAWN.wheelRadius, {
      color: PALETTE.wheel, rest: 0.35, fric: 0.9, label: 'wheel',
    });
  } else if (tool === 'bomb') {
    body = createCircle(x, y, SPAWN.bombRadius, { color: PALETTE.bomb, rest: 0.2, label: 'bomb' });
    world.bombs.set(body.id, SPAWN.bombFuse);
  }
  if (body) world.bodies.push(body);
  return body;
}

/** A little cart: a plank body with two wheels parked under it, ready to be launched. */
export function spawnCart(world, x, y) {
  makeRoom(world);
  const plank = createBox(x, y, 150, 16, { color: PALETTE.plank, fric: 0.85, label: 'plank' });
  const left = createCircle(x - 30, y + 30, 26, { color: PALETTE.wheel, rest: 0.35, fric: 0.9, label: 'wheel' });
  const right = createCircle(x + 30, y + 30, 26, { color: PALETTE.wheel, rest: 0.35, fric: 0.9, label: 'wheel' });
  world.bodies.push(plank, left, right);
  return { plank, left, right };
}

/**
 * Bolt two bodies together at (px, py): they move as one rigid lump afterwards.
 * Returns the joint, or null when they cannot be welded (too far apart, static,
 * or the same body). A weld scores 10 chaos points — building pays too.
 */
export function weldBodies(world, a, b, px, py) {
  const joint = createWeld(a, b, px, py);
  if (!joint) return null;
  world.joints.push(joint);
  world.weldsMade += 1;
  world.score += 10;
  return joint;
}

/** Is this pair already welded? (Two welds between the same bodies are pointless.) */
export function isWelded(world, a, b) {
  return world.joints.some((j) => (j.a === a && j.b === b) || (j.a === b && j.b === a));
}

export function removeBody(world, body) {
  const index = world.bodies.indexOf(body);
  if (index !== -1) world.bodies.splice(index, 1);
  world.bombs.delete(body.id);
  world.joints = weldsFor(world.joints, body);
  if (world.grabbed === body) world.grabbed = null;
  if (world.weldPending === body) world.weldPending = null;
}

export function flipGravity(world) {
  world.gravitySign *= -1;
  for (const b of world.bodies) wakeBody(b);
  world.shake = Math.max(world.shake, 6);
}

/** Start a gust: direction (dx, dy) need not be normalised; accel is px/s^2. */
export function startWind(world, dx, dy, accel) {
  const len = Math.hypot(dx, dy);
  if (len === 0) return;
  world.wind = { active: true, dx: dx / len, dy: dy / len, accel };
}

/** Stop the gust. */
export function stopWind(world) {
  world.wind.active = false;
  world.wind.accel = 0;
}

function burstParticles(world, x, y, count, color, speed, life = 0.6) {
  for (let i = 0; i < count; i += 1) {
    if (world.particles.length >= MAX_PARTICLES) return;
    const a = world.random() * Math.PI * 2;
    const v = speed * (0.3 + world.random() * 0.7);
    world.particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - speed * 0.3,
      life: life * (0.5 + world.random() * 0.5),
      maxLife: life,
      size: 2 + world.random() * 4,
      color,
    });
  }
}

export function detonateBomb(world, bomb) {
  if (!world.bodies.includes(bomb)) return;
  const bx = bomb.x;
  const by = bomb.y;
  removeBody(world, bomb);
  world.shake = 16;
  burstParticles(world, bx, by, 26, '#ff9f1c', 420, 0.8);
  burstParticles(world, bx, by, 14, '#ef476f', 300, 0.7);
  burstParticles(world, bx, by, 10, '#6c757d', 180, 1.1);
  for (const body of world.bodies) {
    if (body.static) continue;
    const dx = body.x - bx;
    const dy = body.y - by;
    const dist = Math.hypot(dx, dy);
    if (dist > SPAWN.bombRadiusPx || dist === 0) continue;
    const falloff = 1 - dist / SPAWN.bombRadiusPx;
    const power = SPAWN.bombPower * falloff;
    wakeBody(body);
    applyImpulse(body, body.x, body.y, (dx / dist) * power * body.mass * 0.12, ((dy / dist) * power - SPAWN.bombLift * falloff) * body.mass * 0.12);
  }
}

function onImpact(world, contact, speed) {
  world.impacts += 1;
  world.score += Math.round(speed / 120);
  burstParticles(world, contact.px, contact.py, 3, PALETTE.particle, 120, 0.5);
  if (speed > 420) {
    for (const body of [contact.a, contact.b]) {
      if (body.label === 'bomb') detonateBomb(world, body);
    }
  }
}

function updateTopple(world) {
  for (const body of world.bodies) {
    if (!body.tower || world.toppledIds.has(body.id)) continue;
    const moved = Math.abs(body.x - body.homeX) > 140 || Math.abs(body.y - body.homeY) > 90 || Math.abs(body.angle) > 0.9;
    if (moved) {
      world.toppledIds.add(body.id);
      world.toppled += 1;
      world.score += 25;
      burstParticles(world, body.x, body.y, 8, PALETTE.accent, 200, 0.7);
    }
  }
}

/** One fixed step: physics, bomb fuses, wind, particles, shake decay and the topple count. */
export function stepWorld(world, dt) {
  world.time += dt;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 30);
  for (const [id, fuse] of [...world.bombs]) {
    const next = fuse - dt;
    if (next <= 0) {
      const bomb = world.bodies.find((b) => b.id === id);
      if (bomb) detonateBomb(world, bomb);
    } else {
      world.bombs.set(id, next);
    }
  }
  // A grabbed body is pulled toward the mouse by a stiff spring.
  if (world.grabbed && world.grabTarget) {
    const b = world.grabbed;
    wakeBody(b);
    const kx = (world.grabTarget.x - b.x) * 14;
    const ky = (world.grabTarget.y - b.y) * 14;
    b.vx += (Math.max(-900, Math.min(900, kx)) - b.vx) * 0.35;
    b.vy += (Math.max(-900, Math.min(900, ky)) - b.vy) * 0.35;
  }
  // A gust pushes every loose body; the gust itself is set by input, so the same
  // inputs always give the same world (deterministic, like everything else here).
  const wind = world.wind.active ? world.wind : null;
  stepBodies(world.bodies, dt, GRAVITY * world.gravitySign, (contact, speed) => onImpact(world, contact, speed), {
    joints: world.joints,
    applyForce: wind
      ? (body) => {
          wakeBody(body);
          body.vx += wind.dx * wind.accel * dt;
          body.vy += wind.dy * wind.accel * dt;
        }
      : null,
  });
  for (const p of world.particles) {
    p.life -= dt;
    p.vy += GRAVITY * world.gravitySign * 0.4 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  world.particles = world.particles.filter((p) => p.life > 0);
  updateTopple(world);
}

/** The body under a point (topmost first), for grabbing and deleting. */
export function bodyAt(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i -= 1) {
    const b = world.bodies[i];
    if (b.static) continue;
    if (b.kind === 'circle') {
      if (Math.hypot(x - b.x, y - b.y) <= b.r + 4) return b;
    } else {
      const c = Math.cos(-b.angle);
      const s = Math.sin(-b.angle);
      const dx = x - b.x;
      const dy = y - b.y;
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      if (Math.abs(lx) <= b.w / 2 + 4 && Math.abs(ly) <= b.h / 2 + 4) return b;
    }
  }
  return null;
}
