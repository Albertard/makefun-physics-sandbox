// Tumbleworks physics, revised: a small 2D rigid-body engine (circles and rotating
// boxes, no library). Collision math lives in contacts.js; this file owns bodies,
// the sequential-impulse solver and weld joints.
//
// How the solver works, in one paragraph: every step, bodies integrate gravity,
// then each pair that overlaps produces a contact manifold — a normal, one or two
// contact points, and per-point accumulated impulses. Points are matched against
// the previous step's manifold for the same pair (same bodies, nearest point),
// so the impulses a contact built up last step carry over: that warm start is
// what keeps a tall stack from shivering. The solver then runs several passes:
// each pass pushes every point's normal velocity toward its target (restitution
// bounce on a real hit, Baumgarte bias against sinking on a resting contact),
// clamped so impulses only ever push apart, and friction along the tangent,
// capped by the normal impulse times mu. Positions get a small slop-corrected
// push apart afterwards. Weld joints are solved in the same passes: two anchor
// points pinned between two bodies, which is enough to hold them rigid together.
//
// Bodies are plain objects; the world owns the list and calls stepBodies every
// fixed step. Deterministic: no clock, no Math.random anywhere in here.

import { SOLVER_ITERATIONS, WELD, WELD_ITERATIONS } from './config.js';
import { boxCorners, findContacts } from './contacts.js';

export { boxCorners };

let nextId = 1;

/** Mass scales with area so a big wheel shoves a small ball around, as it should. */
function massFor(kind, w, h, r, density) {
  const area = kind === 'circle' ? Math.PI * r * r : w * h;
  return Math.max(0.01, (area / 1000) * density);
}

function baseBody(kind, x, y, options) {
  return {
    id: nextId++,
    kind,
    x, y, vx: 0, vy: 0, angle: options.angle ?? 0, av: 0,
    rest: options.rest ?? 0.3,
    fric: options.fric ?? 0.65,
    color: options.color ?? '#ef476f',
    label: options.label ?? kind,
    static: !!options.static,
    tower: !!options.tower,
    homeX: x, homeY: y,
    sleeping: false, sleepTime: 0,
  };
}

export function createCircle(x, y, r, options = {}) {
  const mass = massFor('circle', 0, 0, r, options.density ?? 1);
  const inertia = 0.5 * mass * r * r;
  const body = baseBody('circle', x, y, { ...options, rest: options.rest ?? 0.45, fric: options.fric ?? 0.6 });
  body.label = options.label ?? 'ball';
  body.r = r;
  body.w = r * 2;
  body.h = r * 2;
  body.mass = mass;
  body.invMass = options.static ? 0 : 1 / mass;
  body.inertia = inertia;
  body.invInertia = options.static ? 0 : 1 / inertia;
  return body;
}

export function createBox(x, y, w, h, options = {}) {
  const mass = massFor('box', w, h, 0, options.density ?? 1);
  const inertia = (mass * (w * w + h * h)) / 12;
  const body = baseBody('box', x, y, { ...options, rest: options.rest ?? 0.15, fric: options.fric ?? 0.7 });
  body.label = options.label ?? 'box';
  body.r = 0;
  body.w = w;
  body.h = h;
  body.mass = mass;
  body.invMass = options.static ? 0 : 1 / mass;
  body.inertia = inertia;
  body.invInertia = options.static ? 0 : 1 / inertia;
  return body;
}

/** Apply an impulse (jx, jy) to a body at world point (px, py): linear and angular. */
export function applyImpulse(body, px, py, jx, jy) {
  if (body.invMass === 0) return;
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.av += body.invInertia * (rx * jy - ry * jx);
}

export function wakeBody(body) {
  body.sleeping = false;
  body.sleepTime = 0;
}

/** Velocity of the material point (px, py) on a body, rotation included. */
function pointVelocity(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return { x: body.vx - body.av * ry, y: body.vy + body.av * rx };
}

/** Effective mass along a direction (ux, uy) at point (px, py) for two bodies. */
function effectiveMass(a, b, px, py, ux, uy) {
  const rax = px - a.x;
  const ray = py - a.y;
  const rbx = px - b.x;
  const rby = py - b.y;
  const ra = rax * uy - ray * ux;
  const rb = rbx * uy - rby * ux;
  return a.invMass + b.invMass + ra * ra * a.invInertia + rb * rb * b.invInertia;
}

/**
 * One contact point, prepared for solving: effective masses, restitution and the
 * Baumgarte bias are computed once per step, and the accumulated impulses (jn, jt)
 * are carried in from the matching point last step when there is one.
 */
function preparePoint(a, b, raw, dt, carried) {
  const { nx, ny, pen, px, py } = raw;
  const tx = -ny;
  const ty = nx;
  const point = {
    a, b, nx, ny, tx, ty, px, py, pen,
    massN: effectiveMass(a, b, px, py, nx, ny),
    massT: effectiveMass(a, b, px, py, tx, ty),
    jn: carried ? carried.jn : 0,
    jt: carried ? carried.jt : 0,
    vn0: 0,
    rest: 0,
    bias: 0,
  };
  // Restitution is decided from the approach speed at first sight, before any
  // impulse is applied: a resting contact never bounces, or the stack jitters.
  const va = pointVelocity(a, px, py);
  const vb = pointVelocity(b, px, py);
  point.vn0 = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
  point.rest = -point.vn0 > 60 ? Math.min(a.rest, b.rest) : 0;
  // Baumgarte bias: a separating velocity that grows with the overlap, so a
  // resting stack holds its height instead of slowly sinking into itself.
  point.bias = (0.2 / dt) * Math.max(0, pen - 0.5);
  return point;
}

/** Warm-start: re-apply last step's impulses so the solver starts near the answer. */
function warmStartPoint(point) {
  const { a, b, nx, ny, tx, ty, px, py, jn, jt } = point;
  applyImpulse(a, px, py, -(nx * jn + tx * jt), -(ny * jn + ty * jt));
  applyImpulse(b, px, py, nx * jn + tx * jt, ny * jn + ty * jt);
}

/**
 * One solver pass over a contact point: normal impulse first (accumulated,
 * never negative), then friction along the tangent (accumulated, capped by mu
 * times the normal impulse). Returns the impact speed, for scoring.
 */
function solvePoint(point, onImpact, firstPass) {
  const { a, b, nx, ny, tx, ty, px, py } = point;
  if (point.massN === 0 && point.massT === 0) return 0;
  const va = pointVelocity(a, px, py);
  const vb = pointVelocity(b, px, py);
  const vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
  if (firstPass && onImpact && -vn > 320) onImpact(point, -vn);
  if (point.massN > 0) {
    const target = -point.rest * point.vn0 + point.bias;
    const lambda = (target - vn) / point.massN;
    const next = Math.max(0, point.jn + lambda);
    const d = next - point.jn;
    point.jn = next;
    applyImpulse(a, px, py, -nx * d, -ny * d);
    applyImpulse(b, px, py, nx * d, ny * d);
  }
  if (point.massT > 0) {
    const va2 = pointVelocity(a, px, py);
    const vb2 = pointVelocity(b, px, py);
    const vt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
    const mu = Math.sqrt(a.fric * b.fric);
    const cap = mu * point.jn;
    const next = Math.max(-cap, Math.min(cap, point.jt - vt / point.massT));
    const d = next - point.jt;
    point.jt = next;
    applyImpulse(a, px, py, -tx * d, -ty * d);
    applyImpulse(b, px, py, tx * d, ty * d);
  }
  return -vn;
}

/** Gentle positional push-apart, with slop so resting stacks stay calm. */
function correctPoint(point) {
  const { a, b, nx, ny, pen } = point;
  const totalInv = a.invMass + b.invMass;
  if (totalInv === 0 || pen <= 0.5) return;
  const push = (pen - 0.5) * 0.2;
  a.x -= (nx * push * a.invMass) / totalInv;
  a.y -= (ny * push * a.invMass) / totalInv;
  b.x += (nx * push * b.invMass) / totalInv;
  b.y += (ny * push * b.invMass) / totalInv;
}

// ---- weld joints ----

/** World point of a local anchor: rotate the local offset by the body's angle. */
function anchorWorld(body, local) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + local.x * c - local.y * s, y: body.y + local.x * s + local.y * c };
}

/** Local coordinates of a world point in a body's frame. */
function toLocal(body, px, py) {
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  const dx = px - body.x;
  const dy = py - body.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/**
 * Pin two bodies together at a world point, rigidly: the joint stores two anchor
 * pairs (the weld point, and a second point 40 px along the line between the
 * bodies' centres), each solved as a point-to-point constraint with warm-started
 * accumulated impulses. Two distinct anchors fully determine the relative pose,
 * so the pair moves as one rigid lump. Returns null when the bodies are too far
 * apart to weld, or when either is static.
 */
export function createWeld(a, b, px, py) {
  if (a.static || b.static || a === b) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.hypot(dx, dy) > WELD.maxCentreDistance) return null;
  const len = Math.hypot(dx, dy) || 1;
  const qx = px + (dx / len) * WELD.anchorSpread;
  const qy = py + (dy / len) * 40;
  const joint = {
    a, b,
    anchors: [
      { la: toLocal(a, px, py), lb: toLocal(b, px, py), jx: 0, jy: 0 },
      { la: toLocal(a, qx, qy), lb: toLocal(b, qx, qy), jx: 0, jy: 0 },
    ],
    restAngle: b.angle - a.angle,
  };
  wakeBody(a);
  wakeBody(b);
  return joint;
}

/** One anchor of a weld: drive its two world points together, with bias and warm start. */
function solveWeldAnchor(joint, anchor, dt, warm) {
  const { a, b } = joint;
  const pa = anchorWorld(a, anchor.la);
  const pb = anchorWorld(b, anchor.lb);
  const errX = pb.x - pa.x;
  const errY = pb.y - pa.y;
  if (warm) {
    applyImpulse(a, pa.x, pa.y, -anchor.jx, -anchor.jy);
    applyImpulse(b, pb.x, pb.y, anchor.jx, anchor.jy);
    // Spent: the solver re-accumulates fresh impulses this step.
    anchor.jx = 0;
    anchor.jy = 0;
    return;
  }
  const va = pointVelocity(a, pa.x, pa.y);
  const vb = pointVelocity(b, pb.x, pb.y);
  // Negative feedback: the anchors must approach each other, so the target
  // relative velocity points against the current error (a plus sign here would
  // drive them apart, and the error would grow every step).
  const biasX = -(0.2 / dt) * errX;
  const biasY = -(0.2 / dt) * errY;
  const mX = effectiveMass(a, b, pa.x, pa.y, 1, 0);
  const mY = effectiveMass(a, b, pa.x, pa.y, 0, 1);
  const rvx = vb.x - va.x;
  const rvy = vb.y - va.y;
  let djx = 0;
  let djy = 0;
  if (mX > 0) {
    djx = (biasX - rvx) / mX;
    anchor.jx += djx;
  }
  if (mY > 0) {
    djy = (biasY - rvy) / mY;
    anchor.jy += djy;
  }
  applyImpulse(a, pa.x, pa.y, -djx, -djy);
  applyImpulse(b, pb.x, pb.y, djx, djy);
}

function solveWeld(joint, dt, warm) {
  for (const anchor of joint.anchors) solveWeldAnchor(joint, anchor, dt, warm);
  if (warm) return;
  // Angular hold: keep the relative angle at its welded value. The needed change
  // in relative angular velocity is the bias minus what is already there — each
  // pass must account for the current spin, or the passes stack the same push.
  const target = joint.restAngle - (joint.b.angle - joint.a.angle);
  const totalInv = joint.a.invInertia + joint.b.invInertia;
  if (totalInv === 0) return;
  const relAv = joint.b.av - joint.a.av;
  const needed = (target * 0.2) / dt - relAv;
  const torque = needed / totalInv;
  const clamped = Math.max(-900, Math.min(900, torque));
  joint.a.av -= clamped * joint.a.invInertia;
  joint.b.av += clamped * joint.b.invInertia;
}

/** Drop every weld that touches a body (called when the body is removed). */
export function weldsFor(joints, body) {
  return joints.filter((j) => j.a !== body && j.b !== body);
}

// ---- the step ----

/**
 * Advance every body by dt under gravity: integrate, build manifolds (warm-started
 * from the previous step's cache), solve contacts and welds in several passes,
 * then push overlapping bodies apart. options: { joints, applyForce, onImpact }.
 * applyForce(body, dt) is called per dynamic body before integration (wind).
 * Returns the manifolds found this step (for the caller's cache).
 */
export function stepBodies(bodies, dt, gravity, onImpact, options = {}) {
  const joints = options.joints ?? [];
  const applyForce = options.applyForce ?? null;
  for (const body of bodies) {
    if (body.static || body.sleeping) continue;
    body.vy += gravity * dt;
    if (applyForce) applyForce(body, dt);
    body.vx *= 0.999;
    body.vy *= 0.999;
    body.av *= 0.985;
    body.x += body.vx * dt;
    body.y += body.vy * dt;
    body.angle += body.av * dt;
    const speed = Math.hypot(body.vx, body.vy);
    if (speed > 2400) {
      body.vx = (body.vx / speed) * 2400;
      body.vy = (body.vy / speed) * 2400;
    }
  }

  // Broad phase: bounding circles, then the narrow phase, then warm-start match.
  const cache = stepBodies._cache ?? (stepBodies._cache = new Map());
  const manifolds = [];
  for (let i = 0; i < bodies.length; i += 1) {
    for (let j = i + 1; j < bodies.length; j += 1) {
      const a = bodies[i];
      const b = bodies[j];
      if (a.static && b.static) continue;
      if (a.sleeping && b.sleeping) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const reach = (a.kind === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2) + (b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2);
      if (dx * dx + dy * dy > reach * reach) continue;
      const raw = findContacts(a, b);
      if (raw.length === 0) continue;
      const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
      const old = cache.get(key);
      const points = raw.map((contact) => {
        let carried = null;
        if (old) {
          let best = null;
          let bestDist = Infinity;
          for (const prev of old.points) {
            const ddx = prev.px - contact.px;
            const ddy = prev.py - contact.py;
            const d = ddx * ddx + ddy * ddy;
            if (d < bestDist) {
              bestDist = d;
              best = prev;
            }
          }
          if (best && bestDist < 144) carried = best;
        }
        return preparePoint(a, b, contact, dt, carried);
      });
      manifolds.push({ a, b, points });
      if (a.sleeping && !b.sleeping && Math.hypot(b.vx, b.vy) > 80) wakeBody(a);
      if (b.sleeping && !a.sleeping && Math.hypot(a.vx, a.vy) > 80) wakeBody(b);
    }
  }
  // The cache holds only this step's manifolds: a pair that separated forgets
  // its impulses, so a fresh impact never inherits a stale push.
  cache.clear();
  for (const m of manifolds) cache.set(m.a.id < m.b.id ? `${m.a.id}:${m.b.id}` : `${m.b.id}:${m.a.id}`, m);

  for (const m of manifolds) {
    for (const point of m.points) warmStartPoint(point);
  }
  for (const joint of joints) solveWeld(joint, dt, true);
  for (let pass = 0; pass < SOLVER_ITERATIONS; pass += 1) {
    for (const m of manifolds) {
      for (const point of m.points) solvePoint(point, pass === 0 ? onImpact : null, pass === 0);
    }
    if (pass < WELD_ITERATIONS) {
      for (const joint of joints) solveWeld(joint, dt, false);
    }
  }
  for (const m of manifolds) {
    for (const point of m.points) correctPoint(point);
  }

  // Sleep: a body that has sat nearly still for a while stops being simulated.
  for (const body of bodies) {
    if (body.static || body.sleeping) continue;
    // Welded bodies sleep (and wake) together: one partner moving keeps both awake.
    if (Math.hypot(body.vx, body.vy) < 8 && Math.abs(body.av) < 0.12) {
      body.sleepTime += dt;
      if (body.sleepTime > 0.6) {
        body.sleeping = true;
        body.vx = 0;
        body.vy = 0;
        body.av = 0;
      }
    } else {
      body.sleepTime = 0;
    }
  }
  return manifolds;
}
