// Tumbleworks v3 physics core: a small impulse rigid-body engine.
// Bodies are circles or oriented boxes. Contacts are gathered each
// substep, then solved with sequential impulses, Coulomb friction
// using its own tangential mass, and a gentle Baumgarte bias so
// stacks settle instead of sinking or jittering apart.

let nextBodyId = 1;

export function makeBox(x, y, w, h, opts = {}) {
  const density = opts.density ?? 1;
  const mass = opts.static ? 0 : (w * h * density) / 900;
  const inertia = mass * (w * w + h * h) / 12;
  return baseBody("box", x, y, opts, mass, inertia, { w, h });
}

export function makeCircle(x, y, r, opts = {}) {
  const density = opts.density ?? 1;
  const mass = opts.static ? 0 : (Math.PI * r * r * density) / 900;
  const inertia = 0.5 * mass * r * r;
  return baseBody("circle", x, y, opts, mass, inertia, { r });
}

function baseBody(shape, x, y, opts, mass, inertia, dims) {
  return {
    id: nextBodyId++,
    shape, x, y, ...dims,
    vx: opts.vx ?? 0, vy: opts.vy ?? 0,
    angle: opts.angle ?? 0, av: opts.av ?? 0,
    invMass: mass > 0 ? 1 / mass : 0,
    invI: inertia > 0 ? 1 / inertia : 0,
    friction: opts.friction ?? 0.55,
    restitution: opts.restitution ?? 0.12,
    color: opts.color ?? "#c8a165",
    label: opts.label ?? "",
    kind: opts.kind ?? "part",
    asleep: false, sleepTimer: 0,
    bornAt: 0, homeX: x, homeY: y, homeAngle: opts.angle ?? 0,
  };
}

export function boxCorners(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const hw = b.w / 2, hh = b.h / 2;
  const pts = [];
  for (const [lx, ly] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
    pts.push({ x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c });
  }
  return pts;
}

function boxAxes(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return [{ x: c, y: s }, { x: -s, y: c }];
}

function projectBox(pts, ax) {
  let lo = Infinity, hi = -Infinity;
  for (const p of pts) { const d = p.x * ax.x + p.y * ax.y; if (d < lo) lo = d; if (d > hi) hi = d; }
  return [lo, hi];
}

function pointInBox(px, py, b, pad = 0) {
  const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
  const dx = px - b.x, dy = py - b.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  return Math.abs(lx) <= b.w / 2 + pad && Math.abs(ly) <= b.h / 2 + pad;
}

function collideBoxBox(a, b, out) {
  const pa = boxCorners(a), pb = boxCorners(b);
  const axes = [...boxAxes(a), ...boxAxes(b)];
  let bestDepth = Infinity, bestAxis = null;
  for (const ax of axes) {
    const [loA, hiA] = projectBox(pa, ax);
    const [loB, hiB] = projectBox(pb, ax);
    const overlap = Math.min(hiA, hiB) - Math.max(loA, loB);
    if (overlap < -1) return;
    if (overlap < bestDepth) { bestDepth = overlap; bestAxis = ax; }
  }
  let nx = bestAxis.x, ny = bestAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
  const depth = Math.max(0, bestDepth);
  // Contact points: every corner of one box inside the other (with a
  // 1px skin so resting stacks register), plus the midpoint fallback.
  let added = 0;
  for (const p of pa) if (pointInBox(p.x, p.y, b, 1)) { out.push({ a, b, nx, ny, depth, px: p.x, py: p.y }); added++; }
  for (const p of pb) if (pointInBox(p.x, p.y, a, 1)) { out.push({ a, b, nx, ny, depth, px: p.x, py: p.y }); added++; }
  if (added === 0) out.push({ a, b, nx, ny, depth, px: (a.x + b.x) / 2, py: (a.y + b.y) / 2 });
}

function collideCircleCircle(a, b, out) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const rr = a.r + b.r, d2 = dx * dx + dy * dy;
  if (d2 > rr * rr || d2 === 0) return;
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d, depth = rr - d;
  out.push({ a, b, nx, ny, depth, px: a.x + nx * a.r, py: a.y + ny * a.r });
}

function collideCircleBox(circle, box, out, flipped) {
  const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
  const dx = circle.x - box.x, dy = circle.y - box.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  const hw = box.w / 2, hh = box.h / 2;
  const qx = Math.max(-hw, Math.min(hw, lx));
  const qy = Math.max(-hh, Math.min(hh, ly));
  const ddx = lx - qx, ddy = ly - qy;
  const d2 = ddx * ddx + ddy * ddy;
  if (d2 > circle.r * circle.r) return;
  let nlx, nly, depth, plx, ply;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    nlx = ddx / d; nly = ddy / d; depth = circle.r - d; plx = qx; ply = qy;
  } else {
    const px = hw - Math.abs(lx), py = hh - Math.abs(ly);
    if (px < py) { nlx = lx >= 0 ? 1 : -1; nly = 0; depth = px + circle.r; }
    else { nlx = 0; nly = ly >= 0 ? 1 : -1; depth = py + circle.r; }
    plx = lx; ply = ly;
  }
  const wc = Math.cos(box.angle), ws = Math.sin(box.angle);
  let nx = nlx * wc - nly * ws, ny = nlx * ws + nly * wc;
  const pxw = box.x + plx * wc - ply * ws, pyw = box.y + plx * ws + ply * wc;
  if (flipped) { nx = -nx; ny = -ny; }
  out.push({ a: flipped ? box : circle, b: flipped ? circle : box, nx, ny, depth, px: pxw, py: pyw });
}

export function gatherContacts(bodies) {
  const out = [];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      if (a.invMass === 0 && b.invMass === 0) continue;
      if (a.shape === "box" && b.shape === "box") collideBoxBox(a, b, out);
      else if (a.shape === "circle" && b.shape === "circle") collideCircleCircle(a, b, out);
      else if (a.shape === "circle" && b.shape === "box") collideCircleBox(a, b, out, false);
      else collideCircleBox(b, a, out, true);
    }
  }
  return out;
}

function applyImpulse(ct, jx, jy) {
  const { a, b, px, py } = ct;
  const rax = px - a.x, ray = py - a.y;
  const rbx = px - b.x, rby = py - b.y;
  a.vx -= jx * a.invMass; a.vy -= jy * a.invMass;
  a.av -= a.invI * (rax * jy - ray * jx);
  b.vx += jx * b.invMass; b.vy += jy * b.invMass;
  b.av += b.invI * (rbx * jy - rby * jx);
  return [rax, ray, rbx, rby];
}

function solveContact(ct, dt) {
  const { a, b, nx, ny, depth, px, py } = ct;
  const rax = px - a.x, ray = py - a.y;
  const rbx = px - b.x, rby = py - b.y;
  const rvx = (b.vx - b.av * rby) - (a.vx - a.av * ray);
  const rvy = (b.vy + b.av * rbx) - (a.vy + a.av * rax);
  const velAlong = rvx * nx + rvy * ny;
  const raCn = rax * ny - ray * nx, rbCn = rbx * ny - rby * nx;
  const massNormal = a.invMass + b.invMass + a.invI * raCn * raCn + b.invI * rbCn * rbCn;
  if (massNormal <= 0) return;
  const bias = Math.min(260, 0.25 * Math.max(0, depth - 0.8) / dt);
  const rest = velAlong < -120 ? Math.max(a.restitution, b.restitution) : 0;
  let jn = (-(1 + rest) * velAlong + bias) / massNormal;
  if (jn < 0) jn = 0;
  applyImpulse(ct, nx * jn, ny * jn);
  // Friction with its own tangential effective mass.
  const tx = -ny, ty = nx;
  const rvx2 = (b.vx - b.av * (py - b.y)) - (a.vx - a.av * (py - a.y));
  const rvy2 = (b.vy + b.av * (px - b.x)) - (a.vy + a.av * (px - a.x));
  const velTan = rvx2 * tx + rvy2 * ty;
  const raCt = rax * ty - ray * tx, rbCt = rbx * ty - rby * tx;
  const massTan = a.invMass + b.invMass + a.invI * raCt * raCt + b.invI * rbCt * rbCt;
  if (massTan <= 0) return;
  let jt = -velTan / massTan;
  const mu = Math.sqrt(a.friction * b.friction);
  const maxFriction = mu * jn;
  jt = Math.max(-maxFriction, Math.min(maxFriction, jt));
  applyImpulse(ct, tx * jt, ty * jt);
}

function positionalCorrection(ct) {
  const { a, b, nx, ny, depth } = ct;
  const totalInv = a.invMass + b.invMass;
  if (totalInv <= 0 || depth <= 1.2) return;
  const push = Math.min(14, (depth - 1.2) * 0.35);
  a.x -= nx * push * (a.invMass / totalInv); a.y -= ny * push * (a.invMass / totalInv);
  b.x += nx * push * (b.invMass / totalInv); b.y += ny * push * (b.invMass / totalInv);
}

export function explode(bodies, ex, ey, radius, power) {
  for (const b of bodies) {
    if (b.invMass === 0) continue;
    const dx = b.x - ex, dy = b.y - ey;
    const d = Math.max(24, Math.hypot(dx, dy));
    if (d > radius) continue;
    const fall = 1 - d / radius;
    const kick = power * fall;
    b.vx += (dx / d) * kick; b.vy += (dy / d) * kick - fall * 140;
    b.av += (Math.random() - 0.5) * 4 * fall;
    b.asleep = false; b.sleepTimer = 0;
  }
}

// Sleeping uses contact islands: a body may sleep only when it and
// every body it touches are slow; any fast island member wakes all.
function updateSleep(bodies, contacts, dt) {
  const parent = new Map();
  const find = (id) => { while (parent.get(id) !== id) { parent.set(id, parent.get(parent.get(id))); id = parent.get(id); } return id; };
  for (const b of bodies) parent.set(b.id, b.id);
  for (const ct of contacts) {
    const ra = find(ct.a.id), rb = find(ct.b.id);
    if (ra !== rb) parent.set(ra, rb);
  }
  const islands = new Map();
  for (const b of bodies) {
    const root = find(b.id);
    if (!islands.has(root)) islands.set(root, []);
    islands.get(root).push(b);
  }
  for (const members of islands.values()) {
    const anyFast = members.some((b) => b.invMass > 0 && (Math.hypot(b.vx, b.vy) > 60 || Math.abs(b.av) > 1.6));
    if (anyFast) { for (const b of members) { b.asleep = false; b.sleepTimer = 0; } continue; }
    for (const b of members) {
      if (b.invMass === 0) continue;
      const slow = Math.hypot(b.vx, b.vy) < 26 && Math.abs(b.av) < 1.2;
      if (slow && !b.asleep) {
        b.sleepTimer += dt;
        if (b.sleepTimer > 0.3) { b.asleep = true; b.vx = 0; b.vy = 0; b.av = 0; }
      } else if (!slow) b.sleepTimer = 0;
    }
  }
}

export function stepWorld(world, dt) {
  const substeps = 2, iterations = 12;
  const h = dt / substeps;
  for (let s = 0; s < substeps; s++) {
    for (const b of world.bodies) {
      if (b.invMass === 0 || b.asleep) continue;
      b.vy += world.gravity * h;
      b.vx *= Math.max(0, 1 - 0.02 * h);
      b.vy *= Math.max(0, 1 - 0.02 * h);
      b.av *= Math.max(0, 1 - 0.05 * h);
      b.x += b.vx * h; b.y += b.vy * h; b.angle += b.av * h;
      if (b.x < 20) { b.x = 20; b.vx = Math.abs(b.vx) * 0.3; }
      if (b.x > world.width - 20) { b.x = world.width - 20; b.vx = -Math.abs(b.vx) * 0.3; }
      if (b.y > world.height + 300) { b.y = world.height + 300; b.vy = 0; }
    }
    const contacts = gatherContacts(world.bodies);
    world.lastContacts = contacts;
    for (let it = 0; it < iterations; it++) for (const ct of contacts) solveContact(ct, h);
    for (const ct of contacts) positionalCorrection(ct);
    updateSleep(world.bodies, contacts, h);
  }
}
