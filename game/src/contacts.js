// Tumbleworks narrow phase: where two bodies touch. Circles and rotating boxes only.
// Given a pair, findContacts returns the contact points between them — each one a
// normal (from the first body toward the second), a penetration depth and the point
// where they meet — or an empty list when the pair is apart. The solver in
// physics.js consumes these points; it never does collision math itself.
//
// Box against box uses the separating-axis test over both boxes' face normals, then
// clips the most opposing face of the incident box against the reference face, so a
// flat stack gets two contact points (one per corner) instead of a single guessed
// point that would lever the stack around. Circle against box clamps the circle's
// centre into the box's local frame.

/** The four world-space corners of a box, clockwise from its top-left corner. */
export function boxCorners(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const hw = body.w / 2;
  const hh = body.h / 2;
  const local = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return local.map(([lx, ly]) => ({
    x: body.x + lx * c - ly * s,
    y: body.y + lx * s + ly * c,
  }));
}

function interval(points, ax, ay) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    const d = p.x * ax + p.y * ay;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  return { lo, hi };
}

function boxAxes(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return [
    { x: c, y: s },
    { x: -s, y: c },
  ];
}

/** The four faces of a box: outward normal, distance from centre to the face, half-length, corners. */
function boxFaces(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const k = boxCorners(body);
  return [
    { nx: c, ny: s, half: body.h / 2, out: body.w / 2, pts: [k[1], k[2]] },
    { nx: -c, ny: -s, half: body.h / 2, out: body.w / 2, pts: [k[3], k[0]] },
    { nx: -s, ny: c, half: body.w / 2, out: body.h / 2, pts: [k[2], k[3]] },
    { nx: s, ny: -c, half: body.w / 2, out: body.h / 2, pts: [k[0], k[1]] },
  ];
}

/** Clip a 2-point segment to the half-plane where fn(p) >= 0 (Sutherland–Hodgman, one plane). */
function clipToPlane(segment, fn) {
  const [p0, p1] = segment;
  const d0 = fn(p0);
  const d1 = fn(p1);
  const kept = [];
  if (d0 >= 0) kept.push(p0);
  if ((d0 >= 0) !== (d1 >= 0)) {
    const t = d0 / (d0 - d1);
    kept.push({ x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t });
  }
  if (d1 >= 0) kept.push(p1);
  return kept;
}

function boxBox(a, b) {
  const ca = boxCorners(a);
  const cb = boxCorners(b);
  // Least-penetrating axis wins the reference face.
  let leastPen = Infinity;
  let leastAxis = null;
  let leastFromA = true;
  for (const [fromA, axes] of [[true, boxAxes(a)], [false, boxAxes(b)]]) {
    for (const axis of axes) {
      const pa = interval(ca, axis.x, axis.y);
      const pb = interval(cb, axis.x, axis.y);
      const overlap = Math.min(pa.hi, pb.hi) - Math.max(pa.lo, pb.lo);
      if (overlap <= 0) return [];
      if (overlap < leastPen) {
        leastPen = overlap;
        leastAxis = axis;
        leastFromA = fromA;
      }
    }
  }
  // Normal from a to b; the reference direction runs ref -> inc.
  let nx = leastAxis.x;
  let ny = leastAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const ref = leastFromA ? a : b;
  const inc = leastFromA ? b : a;
  const dirX = leastFromA ? nx : -nx;
  const dirY = leastFromA ? ny : -ny;

  // Reference face: the face whose outward normal best matches the reference direction.
  let refFace = null;
  let bestRef = -Infinity;
  for (const f of boxFaces(ref)) {
    const d = f.nx * dirX + f.ny * dirY;
    if (d > bestRef) {
      bestRef = d;
      refFace = f;
    }
  }
  // Incident face: the most opposing face of the other box.
  let incFace = null;
  let bestInc = Infinity;
  for (const f of boxFaces(inc)) {
    const d = f.nx * dirX + f.ny * dirY;
    if (d < bestInc) {
      bestInc = d;
      incFace = f;
    }
  }
  const centre = { x: ref.x + refFace.nx * refFace.out, y: ref.y + refFace.ny * refFace.out };
  const tx = -refFace.ny;
  const ty = refFace.nx;
  const half = refFace.half;
  let segment = [incFace.pts[0], incFace.pts[1]];
  segment = clipToPlane(segment, (p) => (p.x - centre.x) * tx + (p.y - centre.y) * ty + half);
  segment = clipToPlane(segment, (p) => half - ((p.x - centre.x) * tx + (p.y - centre.y) * ty));
  const points = [];
  for (const p of segment) {
    const sep = (p.x - centre.x) * dirX + (p.y - centre.y) * dirY;
    if (sep > 0.5) continue;
    points.push({ nx, ny, pen: Math.max(0, -sep), px: p.x, py: p.y });
  }
  return points;
}

function circleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = a.r + b.r;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist || distSq === 0) return [];
  const dist = Math.sqrt(distSq);
  const ux = dx / dist;
  const uy = dy / dist;
  return [{ nx: ux, ny: uy, pen: minDist - dist, px: a.x + ux * a.r, py: a.y + uy * a.r }];
}

function circleBox(circle, box, circleFirst) {
  const c = Math.cos(-box.angle);
  const s = Math.sin(-box.angle);
  const dx = circle.x - box.x;
  const dy = circle.y - box.y;
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  const hw = box.w / 2;
  const hh = box.h / 2;
  const qx = Math.max(-hw, Math.min(hw, lx));
  const qy = Math.max(-hh, Math.min(hh, ly));
  let nxL;
  let nyL;
  let pen;
  let pxL;
  let pyL;
  if (qx === lx && qy === ly) {
    // Centre inside the box: leave through the nearest face.
    const exitX = hw - Math.abs(lx);
    const exitY = hh - Math.abs(ly);
    if (exitX < exitY) {
      nxL = lx >= 0 ? 1 : -1;
      nyL = 0;
      pen = exitX + circle.r;
    } else {
      nxL = 0;
      nyL = ly >= 0 ? 1 : -1;
      pen = exitY + circle.r;
    }
    pxL = lx;
    pyL = ly;
  } else {
    const ddx = lx - qx;
    const ddy = ly - qy;
    const dist = Math.hypot(ddx, ddy);
    if (dist >= circle.r) return [];
    nxL = ddx / dist;
    nyL = ddy / dist;
    pen = circle.r - dist;
    pxL = qx;
    pyL = qy;
  }
  const cw = Math.cos(box.angle);
  const sw = Math.sin(box.angle);
  let nx = nxL * cw - nyL * sw;
  let ny = nxL * sw + nyL * cw;
  const px = box.x + pxL * cw - pyL * sw;
  const py = box.y + pxL * sw + pyL * cw;
  // The normal points from the first argument to the second; flip when the
  // circle was first, because the local frame above is box-centred.
  if (circleFirst) {
    nx = -nx;
    ny = -ny;
  }
  return [{ nx, ny, pen, px, py }];
}

/**
 * The contact points between bodies a and b (empty when apart). Every point's
 * normal runs from a to b; pen is how far they overlap at that point.
 */
export function findContacts(a, b) {
  if (a.kind === 'circle' && b.kind === 'circle') return circleCircle(a, b);
  if (a.kind === 'box' && b.kind === 'box') return boxBox(a, b);
  if (a.kind === 'circle') return circleBox(a, b, true);
  return circleBox(b, a, false);
}
