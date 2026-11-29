"use strict";
/*
 * Tumbleworks physics engine: a small impulse-based rigid-body solver
 * for circles and oriented boxes, written for this game.
 *
 * Bodies carry position, velocity, angle and angular velocity. Each
 * step integrates gravity, finds contacts (circle-circle, circle-box
 * and box-box via SAT), then resolves them with sequential impulses:
 * restitution for bounce, Coulomb friction for grip, and a positional
 * pass that pushes interpenetrating bodies apart by inverse mass.
 * Static bodies (the ground, walls, ramps) have zero inverse mass.
 */

// ---------- vector helpers ----------

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

function rotate(x, y, cos, sin) { return [x * cos - y * sin, x * sin + y * cos]; }

// ---------- bodies ----------

let nextBodyId = 1;

function makeCircle(x, y, r, opts) {
  const o = opts || {};
  const density = o.density !== undefined ? o.density : 1;
  const mass = density * Math.PI * r * r / 1000;
  return {
    id: nextBodyId++, shape: "circle",
    x: x, y: y, vx: 0, vy: 0, angle: 0, va: 0,
    r: r, hw: r, hh: r,
    mass: mass, invMass: o.isStatic ? 0 : 1 / mass,
    inertia: 0.5 * mass * r * r, invInertia: o.isStatic ? 0 : 1 / (0.5 * mass * r * r),
    friction: o.friction !== undefined ? o.friction : 0.5,
    restitution: o.restitution !== undefined ? o.restitution : 0.25,
    material: o.material || "metal",
    isStatic: !!o.isStatic,
    grabbed: false,
    sleepTime: 0, asleep: false,
  };
}

function makeBox(x, y, w, h, opts) {
  const o = opts || {};
  const density = o.density !== undefined ? o.density : 1;
  const mass = density * w * h / 1000;
  const inertia = mass * (w * w + h * h) / 12;
  return {
    id: nextBodyId++, shape: "box",
    x: x, y: y, vx: 0, vy: 0, angle: o.angle || 0, va: 0,
    r: 0, hw: w / 2, hh: h / 2,
    mass: mass, invMass: o.isStatic ? 0 : 1 / mass,
    inertia: inertia, invInertia: o.isStatic ? 0 : 1 / inertia,
    friction: o.friction !== undefined ? o.friction : 0.6,
    restitution: o.restitution !== undefined ? o.restitution : 0.08,
    material: o.material || "wood",
    isStatic: !!o.isStatic,
    grabbed: false,
    sleepTime: 0, asleep: false,
  };
}

function cornersOf(b) {
  const cos = Math.cos(b.angle), sin = Math.sin(b.angle);
  const pts = [];
  const local = [[-b.hw, -b.hh], [b.hw, -b.hh], [b.hw, b.hh], [-b.hw, b.hh]];
  for (const [lx, ly] of local) {
    const [rx, ry] = rotate(lx, ly, cos, sin);
    pts.push([b.x + rx, b.y + ry]);
  }
  return pts;
}

function pointVelocity(b, px, py) {
  const rx = px - b.x, ry = py - b.y;
  return [b.vx - b.va * ry, b.vy + b.va * rx];
}

// ---------- collision detection ----------
// Every detector returns null or {nx, ny, depth, px, py} with the
// normal pointing from body a to body b and (px, py) the contact point.

const SKIN = 1.0; // near-touch counts as contact, so resting pairs never flicker

function collideCircleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= (rr + SKIN) * (rr + SKIN)) return null;
  const d = Math.sqrt(d2) || 0.0001;
  const nx = dx / d, ny = dy / d;
  return { nx: nx, ny: ny, depth: Math.max(rr - d, 0), px: a.x + nx * a.r, py: a.y + ny * a.r };
}

function collideCircleBox(circle, box) {
  // Work in the box's frame, find the closest point on the box.
  const cos = Math.cos(-box.angle), sin = Math.sin(-box.angle);
  const [lx, ly] = rotate(circle.x - box.x, circle.y - box.y, cos, sin);
  const cx = clamp(lx, -box.hw, box.hw);
  const cy = clamp(ly, -box.hh, box.hh);
  let nx, ny, depth, px, py;
  if (cx === lx && cy === ly) {
    // Circle centre is inside the box: push out along the shallowest face.
    const dxOut = box.hw - Math.abs(lx), dyOut = box.hh - Math.abs(ly);
    let lxn, lyn, pen;
    if (dxOut < dyOut) { lxn = lx >= 0 ? 1 : -1; lyn = 0; pen = dxOut + circle.r; }
    else { lxn = 0; lyn = ly >= 0 ? 1 : -1; pen = dyOut + circle.r; }
    const wc = Math.cos(box.angle), ws = Math.sin(box.angle);
    const [wnx, wny] = rotate(lxn, lyn, wc, ws);
    nx = wnx; ny = wny; depth = pen;
    px = circle.x; py = circle.y;
  } else {
    // Closest point route: normal points from the box toward the circle.
    const dx = lx - cx, dy = ly - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= (circle.r + SKIN) * (circle.r + SKIN)) return null;
    const d = Math.sqrt(d2) || 0.0001;
    const wc = Math.cos(box.angle), ws = Math.sin(box.angle);
    const [wnx, wny] = rotate(dx / d, dy / d, wc, ws);
    const [wpx, wpy] = rotate(cx, cy, wc, ws);
    nx = wnx; ny = wny; depth = Math.max(circle.r - d, 0);
    px = box.x + wpx; py = box.y + wpy;
  }
  return { nx: nx, ny: ny, depth: depth, px: px, py: py };
}

function collideBoxBox(a, b) {
  // SAT over both boxes' axes. Contacts are every vertex of one box
  // inside the other (two for a flat face), because a single contact
  // point under a stacked box acts like a seesaw and towers fall over
  // on their own; two points share the load and stacks stand.
  const axes = [];
  for (const bdy of [a, b]) {
    const cos = Math.cos(bdy.angle), sin = Math.sin(bdy.angle);
    axes.push([cos, sin]);
    axes.push([-sin, cos]);
  }
  const ca = cornersOf(a), cb = cornersOf(b);
  let bestOverlap = Infinity, bestAxis = null;
  for (const [ax, ay] of axes) {
    let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
    for (const [px, py] of ca) { const p = px * ax + py * ay; if (p < minA) minA = p; if (p > maxA) maxA = p; }
    for (const [px, py] of cb) { const p = px * ax + py * ay; if (p < minB) minB = p; if (p > maxB) maxB = p; }
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= -SKIN) return null;
    if (overlap < bestOverlap) { bestOverlap = overlap; bestAxis = [ax, ay]; }
  }
  let [nx, ny] = bestAxis;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
  const points = [];
  collectInside(cb, a, points);
  collectInside(ca, b, points);
  if (points.length === 0) {
    // Skin contact only (faces a hair apart, no vertex inside):
    // use the facing surface points nearest each other's centre.
    points.push(closestPointOnBox(a, b.x, b.y));
    points.push(closestPointOnBox(b, a.x, a.y));
  }
  const depth = Math.max(bestOverlap, 0);
  return points.map(([px, py]) => ({ nx: nx, ny: ny, depth: depth, px: px, py: py }));
}

function closestPointOnBox(box, x, y) {
  const cos = Math.cos(-box.angle), sin = Math.sin(-box.angle);
  const [lx, ly] = rotate(x - box.x, y - box.y, cos, sin);
  const cx = clamp(lx, -box.hw, box.hw), cy = clamp(ly, -box.hh, box.hh);
  const wc = Math.cos(box.angle), ws = Math.sin(box.angle);
  const [wx, wy] = rotate(cx, cy, wc, ws);
  return [box.x + wx, box.y + wy];
}

function collectInside(points, box, out) {
  const cos = Math.cos(-box.angle), sin = Math.sin(-box.angle);
  for (const [px, py] of points) {
    const [lx, ly] = rotate(px - box.x, py - box.y, cos, sin);
    if (Math.abs(lx) <= box.hw && Math.abs(ly) <= box.hh) out.push([px, py]);
  }
}

function collide(a, b) {
  // Detectors return one contact or, for box-box, a list of them.
  // collideCircleBox reports a normal pointing from the box toward the
  // circle; flip it when the circle is body a so normals always run a->b.
  if (a.shape === "circle" && b.shape === "circle") return collideCircleCircle(a, b);
  if (a.shape === "circle" && b.shape === "box") {
    const c = collideCircleBox(a, b);
    if (c) { c.nx = -c.nx; c.ny = -c.ny; }
    return c;
  }
  if (a.shape === "box" && b.shape === "circle") return collideCircleBox(b, a);
  return collideBoxBox(a, b);
}

// ---------- the world ----------

function makeWorld() {
  return {
    bodies: [],
    gravity: 1500,        // px / s^2, downward
    airDrag: 0.02,         // gentle velocity damping per second
    contacts: [],
    onImpact: null,        // callback(a, b, speed) for sound/particles
  };
}

function addBody(world, body) {
  world.bodies.push(body);
  return body;
}

function removeBody(world, body) {
  const i = world.bodies.indexOf(body);
  if (i >= 0) world.bodies.splice(i, 1);
}

function applyExplosion(world, x, y, radius, power) {
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    wake(b);
    const dx = b.x - x, dy = b.y - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > radius) continue;
    const fall = 1 - d / radius;
    const push = power * fall;
    const nx = d > 1 ? dx / d : 0, ny = d > 1 ? dy / d : -1;
    b.vx += nx * push;
    b.vy += ny * push - 140 * fall;
    b.va += (((b.id * 37) % 10) / 10 - 0.5) * 9 * fall; // id hash, deterministic
  }
}

function wake(b) {
  b.asleep = false;
  b.sleepTime = 0;
}

function stepWorld(world, dt) {
  // Two substeps: half the gravity velocity and penetration per
  // solve makes stacks markedly steadier for the same code.
  stepOnce(world, dt / 2);
  stepOnce(world, dt / 2);
}

function stepOnce(world, dt) {
  const bodies = world.bodies;
  // Integrate forces. Sleeping bodies are skipped entirely: a stack
  // that has settled stays settled instead of jittering itself apart.
  for (const b of bodies) {
    if (b.isStatic || b.grabbed || b.asleep) continue;
    b.vy += world.gravity * dt;
    const drag = Math.max(0, 1 - world.airDrag * dt);
    b.vx *= drag; b.vy *= drag; b.va *= Math.max(0, 1 - 0.05 * dt);
    b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.va * dt;
    // Safety net: a body squeezed past a wall or the floor in one
    // step is pulled back inside the stage instead of falling out
    // of the world (scenes set world.bounds).
    if (world.bounds) {
      const bd = world.bounds;
      if (b.x < bd.minX) { b.x = bd.minX; b.vx = Math.abs(b.vx) * 0.3; }
      if (b.x > bd.maxX) { b.x = bd.maxX; b.vx = -Math.abs(b.vx) * 0.3; }
      if (b.y > bd.maxY) { b.y = bd.maxY; b.vy = -Math.abs(b.vy) * 0.2; }
    }
  }
  // Find contacts.
  const contacts = [];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      if (a.isStatic && b.isStatic) continue;
      // Cheap broadphase: bounding circles.
      const ra = Math.hypot(a.hw, a.hh), rb = Math.hypot(b.hw, b.hh);
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx * dx + dy * dy > (ra + rb) * (ra + rb)) continue;
      const found = collide(a, b);
      if (!found) continue;
      for (const c of Array.isArray(found) ? found : [found]) {
        c.a = a; c.b = b; contacts.push(c);
      }
    }
  }
  world.contacts = contacts;
  // Island wake: group the dynamic bodies into contact islands. If
  // anything in an island is moving at speed, every sleeper in the
  // island wakes BEFORE the solve - otherwise a fast ball dies
  // against the first plank of a sleeping tower, because that plank
  // is pinned between sleepers the solver treats as infinite mass.
  const parent = new Map();
  const find = (x) => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r);
    return r;
  };
  for (const b of bodies) if (!b.isStatic) parent.set(b, b);
  for (const c of contacts) {
    if (c.a.isStatic || c.b.isStatic) continue;
    const ra = find(c.a), rb = find(c.b);
    if (ra !== rb) parent.set(ra, rb);
  }
  const islandFast = new Map();
  for (const b of bodies) {
    if (b.isStatic) continue;
    const r = find(b);
    const sp = Math.hypot(b.vx, b.vy);
    islandFast.set(r, Math.max(islandFast.get(r) || 0, sp));
  }
  for (const b of bodies) {
    if (!b.isStatic && b.asleep && (islandFast.get(find(b)) || 0) > 60) wake(b);
  }
  // Resolve: enough impulse iterations for the support impulse to
  // travel the full height of a stack in one step, then correction.
  for (let iter = 0; iter < 12; iter++) {
    for (const c of contacts) resolveContact(world, c, dt, iter === 0);
  }
  for (const c of contacts) correctPositions(c);
  // Sleep bookkeeping, done after the solve when a resting body's
  // velocity is truly near zero (before the solve it still carries
  // this step's gravity). A body touching nothing wakes up - its
  // support is gone. A body may only drift off when every body it
  // touches is also slow, static or asleep: a structure sleeps as a
  // whole or not at all, because one sleeper among awake neighbours
  // counts as infinitely heavy and tips the rest over.
  const partners = new Map();
  for (const c of contacts) {
    if (!partners.has(c.a)) partners.set(c.a, []);
    if (!partners.has(c.b)) partners.set(c.b, []);
    partners.get(c.a).push(c.b);
    partners.get(c.b).push(c.a);
  }
  // Thresholds sit above the solver's resting jitter (a settled body
  // still shows ~20 px/s of solve noise), so "slow" means settled.
  const slow = (b) => Math.hypot(b.vx, b.vy) < 26 && Math.abs(b.va) < 1.2;
  for (const b of bodies) {
    if (b.isStatic || b.grabbed) continue;
    if (b.asleep) {
      if (!partners.has(b)) wake(b);
      continue;
    }
    const neighbours = partners.get(b) || [];
    const settled = neighbours.length > 0 &&
      neighbours.every((n) => n.isStatic || n.asleep || slow(n));
    if (settled && slow(b)) {
      b.sleepTime += dt;
      if (b.sleepTime > 0.3) {
        b.asleep = true;
        b.vx = 0; b.vy = 0; b.va = 0;
      }
    } else {
      b.sleepTime = 0;
    }
  }
}

// A sleeping body counts as immovable until a real impact wakes it.
function effInvMass(b) { return b.asleep ? 0 : b.invMass; }
function effInvInertia(b) { return b.asleep ? 0 : b.invInertia; }

function resolveContact(world, c, dt, reportImpact) {
  const a = c.a, b = c.b;
  const rx1 = c.px - a.x, ry1 = c.py - a.y;
  const rx2 = c.px - b.x, ry2 = c.py - b.y;
  const [v1x, v1y] = pointVelocity(a, c.px, c.py);
  const [v2x, v2y] = pointVelocity(b, c.px, c.py);
  const rvx = v2x - v1x, rvy = v2y - v1y;
  const vn = rvx * c.nx + rvy * c.ny;
  // Baumgarte bias: penetration becomes a target separating velocity,
  // so the velocity solver itself holds stacks up instead of relying
  // on the positional pass alone. Separating faster than the bias is
  // fine and needs no impulse.
  const bias = Math.min(0.25 * Math.max(c.depth - 0.8, 0) / dt, 260);
  if (vn > bias) return; // already separating fast enough
  // A real push wakes a sleeper before the impulse is computed
  // (a resting neighbour's vn is only about -25, one step of gravity).
  if (a.asleep && vn < -45) wake(a);
  if (b.asleep && vn < -45) wake(b);
  const imA = effInvMass(a), imB = effInvMass(b);
  const iiA = effInvInertia(a), iiB = effInvInertia(b);
  const raCn = rx1 * c.ny - ry1 * c.nx, rbCn = rx2 * c.ny - ry2 * c.nx;
  const massSum = imA + imB + iiA * raCn * raCn + iiB * rbCn * rbCn;
  if (massSum === 0) return;
  const rest = Math.min(a.restitution, b.restitution);
  const bounceVel = vn < -120 ? -rest * vn : 0; // rest threshold kills jitter
  const targetVn = Math.max(bias, bounceVel);
  let jn = (targetVn - vn) / massSum;
  applyImpulse(a, b, c.px, c.py, -jn * c.nx, -jn * c.ny, jn * c.nx, jn * c.ny, imA, iiA, imB, iiB);
  // Friction along the tangent, with the tangent's own effective
  // mass: reusing the normal's mass sum overdrives the friction
  // impulse and bleeds speed from anything rolling.
  const [w1x, w1y] = pointVelocity(a, c.px, c.py);
  const [w2x, w2y] = pointVelocity(b, c.px, c.py);
  const tx = -c.ny, ty = c.nx;
  const vt = (w2x - w1x) * tx + (w2y - w1y) * ty;
  const raCt = rx1 * ty - ry1 * tx, rbCt = rx2 * ty - ry2 * tx;
  const massSumT = imA + imB + iiA * raCt * raCt + iiB * rbCt * rbCt;
  let jt = massSumT > 0 ? -vt / massSumT : 0;
  const mu = Math.sqrt(a.friction * b.friction);
  jt = clamp(jt, -mu * jn, mu * jn);
  applyImpulse(a, b, c.px, c.py, -jt * tx, -jt * ty, jt * tx, jt * ty, imA, iiA, imB, iiB);
  if (reportImpact && world.onImpact && jn > 60) {
    world.onImpact(a, b, Math.abs(vn));
  }
}

function applyImpulse(a, b, px, py, ix1, iy1, ix2, iy2, imA, iiA, imB, iiB) {
  a.vx += ix1 * imA; a.vy += iy1 * imA;
  a.va += iiA * ((px - a.x) * iy1 - (py - a.y) * ix1);
  b.vx += ix2 * imB; b.vy += iy2 * imB;
  b.va += iiB * ((px - b.x) * iy2 - (py - b.y) * ix2);
}

function correctPositions(c) {
  const a = c.a, b = c.b;
  const total = effInvMass(a) + effInvMass(b);
  if (total === 0) return;
  const slop = 1.2, percent = 0.35;
  // Cap the depth a single step may correct: a freak deep overlap
  // must ease out over a few steps, not pop like a spring.
  const depth = Math.min(c.depth, 14);
  const corr = Math.max(depth - slop, 0) * percent / total;
  a.x -= c.nx * corr * effInvMass(a); a.y -= c.ny * corr * effInvMass(a);
  b.x += c.nx * corr * effInvMass(b); b.y += c.ny * corr * effInvMass(b);
}

function kineticEnergy(world) {
  let e = 0;
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    e += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy) / 10000;
  }
  return e;
}

// Export for the game script (classic script: attach to window).
window.TWEngine = {
  makeCircle, makeBox, makeWorld, addBody, removeBody,
  applyExplosion, stepWorld, kineticEnergy, cornersOf, wake,
};
