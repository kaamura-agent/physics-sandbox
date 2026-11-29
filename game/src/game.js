"use strict";
/*
 * Tumbleworks: game glue. Owns the canvas, the toolbar, pointer and
 * keyboard input, the sound effects (WebAudio, synthesised - no audio
 * files), impact particles, the fixed-step main loop and the
 * deterministic screenshot modes (?shot=start|collapse|car|rubble).
 */

const E = window.TWEngine;
const S = window.TWScenes;

const canvas = document.getElementById("stage");
const ctx = canvas.getContext("2d");
const W = S.STAGE_W, H = S.STAGE_H;

const params = new URLSearchParams(location.search);
const shotMode = params.get("shot");

let world = E.makeWorld();
let currentScene = "tower";
let tool = "grab";
let paused = false;
let showTitle = true;
let particles = [];
let flashes = [];
let startPositions = new Map();
let audioCtx = null;

// ---------- sound (synthesised, created on first pointer use) ----------

function ensureAudio() {
  if (shotMode) return;
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; }
  }
}

function thock(speed) {
  if (!audioCtx || speed < 140) return;
  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "triangle";
  osc.frequency.value = Math.max(60, 220 - speed * 0.12);
  gain.gain.setValueAtTime(Math.min(0.25, speed / 2400), t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(t); osc.stop(t + 0.1);
}

function boomSound() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;
  const len = audioCtx.sampleRate * 0.35;
  const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.5, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  const filter = audioCtx.createBiquadFilter();
  filter.type = "lowpass"; filter.frequency.value = 420;
  src.connect(filter).connect(gain).connect(audioCtx.destination);
  src.start(t);
}

// ---------- scenes ----------

const sceneBuilders = {
  tower: S.buildTower,
  pyramid: S.buildPyramid,
  car: S.buildCar,
  dominoes: S.buildDominoes,
};

function loadScene(name) {
  currentScene = name;
  world = E.makeWorld();
  world.onImpact = onImpact;
  sceneBuilders[name](E, world);
  startPositions = new Map();
  for (const b of world.bodies) {
    if (!b.isStatic) startPositions.set(b.id, [b.x, b.y]);
  }
  particles = [];
  flashes = [];
  document.querySelectorAll("[data-scene]").forEach((el) => {
    el.classList.toggle("active", el.getAttribute("data-scene") === name);
  });
}

function partsMoved() {
  let n = 0;
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    const s = startPositions.get(b.id);
    if (s && Math.hypot(b.x - s[0], b.y - s[1]) > 46) n++;
  }
  return n;
}

// ---------- particles and flashes ----------

function onImpact(a, b, speed) {
  thock(speed);
  if (shotMode || speed < 260) return;
  const n = Math.min(6, (speed / 120) | 0);
  for (let i = 0; i < n; i++) {
    particles.push({
      x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
      vx: (Math.random() - 0.5) * 260, vy: -Math.random() * 220,
      life: 0.5 + Math.random() * 0.3, size: 2 + Math.random() * 3,
      color: "216,180,110",
    });
  }
}

function stepParticles(dt) {
  for (const p of particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; p.life -= dt;
  }
  particles = particles.filter((p) => p.life > 0);
  for (const f of flashes) f.life -= dt * 3.2;
  flashes = flashes.filter((f) => f.life > 0);
}

// ---------- input ----------

let dragBody = null;
let pointer = { x: 0, y: 0, down: false };

function canvasPos(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (evt.clientX - rect.left) * (W / rect.width),
    y: (evt.clientY - rect.top) * (H / rect.height),
  };
}

function bodyAt(x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (b.isStatic) continue;
    if (b.shape === "circle") {
      if (Math.hypot(x - b.x, y - b.y) <= b.r + 4) return b;
    } else {
      const cos = Math.cos(-b.angle), sin = Math.sin(-b.angle);
      const dx = x - b.x, dy = y - b.y;
      const lx = dx * cos - dy * sin, ly = dx * sin + dy * cos;
      if (Math.abs(lx) <= b.hw + 4 && Math.abs(ly) <= b.hh + 4) return b;
    }
  }
  return null;
}

function explodeAt(x, y) {
  E.applyExplosion(world, x, y, 240, 620);
  flashes.push({ x: x, y: y, life: 1 });
  for (let i = 0; i < 26; i++) {
    const ang = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 420;
    particles.push({
      x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 80,
      life: 0.4 + Math.random() * 0.5, size: 2 + Math.random() * 4,
      color: "255,150,60",
    });
  }
  boomSound();
}

function spawnAt(x, y) {
  if (tool === "box") E.addBody(world, E.makeBox(x, y, 52, 52, { material: "crate" }));
  else if (tool === "ball") E.addBody(world, E.makeCircle(x, y, 24, { material: "metal", restitution: 0.4 }));
  else if (tool === "plank") E.addBody(world, E.makeBox(x, y, 170, 16, { material: "wood" }));
  else if (tool === "balloon") E.addBody(world, E.makeCircle(x, y, 19, { material: "rubber", restitution: 0.8, density: 0.5 }));
}

canvas.addEventListener("pointerdown", (evt) => {
  ensureAudio();
  showTitle = false;
  const p = canvasPos(evt);
  pointer = { x: p.x, y: p.y, down: true };
  canvas.setPointerCapture(evt.pointerId);
  if (tool === "grab") {
    dragBody = bodyAt(p.x, p.y);
    if (dragBody) { E.wake(dragBody); dragBody.grabbed = true; dragBody.vx = 0; dragBody.vy = 0; dragBody.va = 0; }
  } else if (tool === "bomb") {
    explodeAt(p.x, p.y);
  } else if (tool === "erase") {
    const b = bodyAt(p.x, p.y);
    if (b) E.removeBody(world, b);
  } else {
    spawnAt(p.x, p.y);
  }
});

canvas.addEventListener("pointermove", (evt) => {
  const p = canvasPos(evt);
  pointer.x = p.x; pointer.y = p.y;
});

function endDrag() {
  if (dragBody) { dragBody.grabbed = false; dragBody = null; }
  pointer.down = false;
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);

function dragForce(dt) {
  if (!dragBody) return;
  const k = 110, damp = 14, cap = 2600;
  let ax = (pointer.x - dragBody.x) * k - dragBody.vx * damp;
  let ay = (pointer.y - dragBody.y) * k - dragBody.vy * damp;
  const m = Math.hypot(ax, ay);
  if (m > cap) { ax = ax / m * cap; ay = ay / m * cap; }
  dragBody.vx += ax * dt; dragBody.vy += ay * dt;
  dragBody.x += dragBody.vx * dt; dragBody.y += dragBody.vy * dt;
}

// ---------- toolbar wiring ----------

function selectTool(name) {
  tool = name;
  document.querySelectorAll("[data-tool]").forEach((el) => {
    el.classList.toggle("active", el.getAttribute("data-tool") === name);
  });
}

document.querySelectorAll("[data-tool]").forEach((el) => {
  el.addEventListener("click", () => selectTool(el.getAttribute("data-tool")));
});
document.querySelectorAll("[data-scene]").forEach((el) => {
  el.addEventListener("click", () => { ensureAudio(); loadScene(el.getAttribute("data-scene")); });
});
document.getElementById("btn-pause").addEventListener("click", () => {
  paused = !paused;
  document.getElementById("btn-pause").textContent = paused ? "Resume" : "Pause";
});
document.getElementById("btn-clear").addEventListener("click", () => {
  world.bodies = world.bodies.filter((b) => b.isStatic);
});
document.getElementById("btn-reset").addEventListener("click", () => loadScene(currentScene));
document.getElementById("gravity").addEventListener("input", (evt) => {
  world.gravity = Number(evt.target.value);
  document.getElementById("gravity-val").textContent = String(world.gravity);
});

window.addEventListener("keydown", (evt) => {
  const tools = { "1": "grab", "2": "box", "3": "ball", "4": "plank", "5": "bomb", "6": "erase" };
  if (tools[evt.key]) selectTool(tools[evt.key]);
  else if (evt.key === " ") { evt.preventDefault(); document.getElementById("btn-pause").click(); }
  else if (evt.key === "c" || evt.key === "C") document.getElementById("btn-clear").click();
  else if (evt.key === "r" || evt.key === "R") loadScene(currentScene);
  else if (evt.key === "g" || evt.key === "G") {
    world.gravity = -world.gravity;
    document.getElementById("gravity").value = String(world.gravity);
    document.getElementById("gravity-val").textContent = String(world.gravity);
  }
});

// ---------- rendering ----------

const MATERIALS = {
  wood:   { fill: "#c99a5e", edge: "#8a5a28", label: "wood" },
  brick:  { fill: "#a34a36", edge: "#6e2a1e", label: "brick" },
  crate:  { fill: "#bd9054", edge: "#7d5a2a", label: "crate" },
  metal:  { fill: "#b9c2cc", edge: "#6d7680", label: "steel" },
  wreck:  { fill: "#3c4148", edge: "#191c20", label: "iron" },
  gold:   { fill: "#e8b93c", edge: "#9a7414", label: "brass" },
  rubber: { fill: "#e0584a", edge: "#93332a", label: "rubber" },
  wheel:  { fill: "#2c2f33", edge: "#101214", label: "tyre" },
  carbody:{ fill: "#2e7f86", edge: "#17494e", label: "car" },
  domino: { fill: "#efe9dc", edge: "#8f887a", label: "domino" },
  ground: { fill: "#33424f", edge: "#1d2831", label: "ground" },
  ramp:   { fill: "#5d7183", edge: "#35434f", label: "ramp" },
};

function drawBackground() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#24313d");
  grad.addColorStop(1, "#141c24");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(140,170,200,0.07)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = 0; y <= H; y += 40) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
}

function drawBody(b) {
  const m = MATERIALS[b.material] || MATERIALS.wood;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  // Soft shadow on the floor for dynamic bodies.
  ctx.restore();
  ctx.save();
  if (!b.isStatic) {
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(b.x, S.FLOOR_Y + 8, (b.hw + b.hh) * 0.8, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  ctx.fillStyle = m.fill;
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 2;
  if (b.shape === "circle") {
    ctx.beginPath();
    ctx.arc(0, 0, b.r, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    if (b.material === "metal" || b.material === "gold" || b.material === "wreck") {
      const g = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.4, b.r * 0.15, 0, 0, b.r);
      g.addColorStop(0, "rgba(255,255,255,0.55)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
    }
    if (b.material === "wheel") {
      ctx.fillStyle = "#c7ccd1";
      ctx.beginPath(); ctx.arc(0, 0, b.r * 0.38, 0, Math.PI * 2); ctx.fill();
    }
    // A spoke line so rotation reads in stills.
    ctx.strokeStyle = m.edge;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(b.r * 0.85, 0); ctx.stroke();
  } else {
    const w = b.hw * 2, h = b.hh * 2;
    ctx.fillRect(-b.hw, -b.hh, w, h);
    ctx.strokeRect(-b.hw, -b.hh, w, h);
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.lineWidth = 1.5;
    if (b.material === "wood") {
      ctx.beginPath();
      ctx.moveTo(-b.hw + 5, -b.hh * 0.4); ctx.lineTo(b.hw - 5, -b.hh * 0.4);
      ctx.moveTo(-b.hw + 5, b.hh * 0.35); ctx.lineTo(b.hw - 5, b.hh * 0.35);
      ctx.stroke();
    } else if (b.material === "brick") {
      ctx.beginPath();
      ctx.moveTo(-b.hw, 0); ctx.lineTo(b.hw, 0);
      ctx.moveTo(0, -b.hh); ctx.lineTo(0, 0);
      ctx.moveTo(-b.hw * 0.4, 0); ctx.lineTo(-b.hw * 0.4, b.hh);
      ctx.stroke();
    } else if (b.material === "crate") {
      ctx.beginPath();
      ctx.moveTo(-b.hw, -b.hh); ctx.lineTo(b.hw, b.hh);
      ctx.moveTo(b.hw, -b.hh); ctx.lineTo(-b.hw, b.hh);
      ctx.stroke();
    } else if (b.material === "carbody") {
      // Cabin, windows and wheels painted on the one car body.
      ctx.fillStyle = m.fill;
      ctx.strokeStyle = m.edge;
      ctx.beginPath();
      ctx.moveTo(-26, -b.hh); ctx.lineTo(-12, -b.hh - 20); ctx.lineTo(24, -b.hh - 20);
      ctx.lineTo(38, -b.hh); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(215,242,248,0.9)";
      ctx.fillRect(-8, -b.hh - 16, 12, 12);
      ctx.fillRect(8, -b.hh - 16, 12, 12);
      for (const wx of [-40, 40]) {
        ctx.fillStyle = "#22252a";
        ctx.beginPath(); ctx.arc(wx, b.hh - 2, 15, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#c7ccd1";
        ctx.beginPath(); ctx.arc(wx, b.hh - 2, 6, 0, Math.PI * 2); ctx.fill();
      }
    } else if (b.material === "domino") {
      ctx.fillStyle = "#3a3a3a";
      ctx.beginPath(); ctx.arc(0, -b.hh * 0.45, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(0, b.hh * 0.45, 3.4, 0, Math.PI * 2); ctx.fill();
    } else if (b.material === "ground") {
      ctx.fillStyle = "#476b52";
      ctx.fillRect(-b.hw, -b.hh, w, 7);
    }
  }
  ctx.restore();
}

function drawOverlay() {
  const moved = partsMoved();
  // Result banner once a construction has really come down.
  if (moved >= 12) {
    ctx.fillStyle = "rgba(10,14,18,0.72)";
    ctx.fillRect(W / 2 - 285, 86, 570, 64);
    ctx.strokeStyle = "#e8b93c";
    ctx.lineWidth = 2;
    ctx.strokeRect(W / 2 - 285, 86, 570, 64);
    ctx.fillStyle = "#f4e9c8";
    ctx.font = "700 27px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("STRUCTURE DOWN!  " + moved + " parts moved", W / 2, 127);
    ctx.textAlign = "left";
  }
  if (showTitle) {
    ctx.fillStyle = "rgba(10,14,18,0.78)";
    ctx.fillRect(28, 84, 470, 128);
    ctx.strokeStyle = "#e8b93c";
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 84, 470, 128);
    ctx.fillStyle = "#f4e9c8";
    ctx.font = "800 37px system-ui, sans-serif";
    ctx.fillText("TUMBLEWORKS", 48, 130);
    ctx.font = "400 19px system-ui, sans-serif";
    ctx.fillStyle = "#cfe0ec";
    ctx.fillText("A physics sandbox: build it, then knock it down.", 48, 162);
    ctx.fillText("Drag parts, drop bombs, flip gravity (G).", 48, 190);
  }
  // Particles and explosion flashes.
  for (const f of flashes) {
    const g = ctx.createRadialGradient(f.x, f.y, 4, f.x, f.y, 200);
    g.addColorStop(0, "rgba(255,190,80," + (0.75 * f.life) + ")");
    g.addColorStop(1, "rgba(255,120,40,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(f.x, f.y, 200, 0, Math.PI * 2); ctx.fill();
  }
  for (const p of particles) {
    ctx.fillStyle = "rgba(" + p.color + "," + Math.max(0, p.life) + ")";
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
}

function draw() {
  drawBackground();
  for (const b of world.bodies) drawBody(b);
  drawOverlay();
}

// ---------- HUD ----------

const statEl = document.getElementById("stats");
const chaosEl = document.getElementById("chaos-fill");
function updateHud() {
  const dynamic = world.bodies.filter((b) => !b.isStatic).length;
  statEl.textContent = dynamic + " parts · " + partsMoved() + " moved";
  const e = Math.min(100, E.kineticEnergy(world) * 2.2);
  chaosEl.style.width = e.toFixed(0) + "%";
}

// ---------- main loop ----------

const STEP = 1 / 60;
let accumulator = 0;
let lastTime = null;

function frame(now) {
  requestAnimationFrame(frame);
  if (lastTime === null) lastTime = now;
  let dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (!paused) {
    accumulator += dt;
    while (accumulator >= STEP) {
      dragForce(STEP);
      E.stepWorld(world, STEP);
      stepParticles(STEP);
      accumulator -= STEP;
    }
  }
  draw();
  updateHud();
}

// ---------- screenshot modes (deterministic) ----------

function runShot(mode) {
  const stepsOverride = Number(params.get("steps") || 0);
  if (mode === "car") {
    loadScene("car");
    showTitle = false;
    for (let i = 0, n = stepsOverride || 155; i < n; i++) E.stepWorld(world, STEP);
  } else if (mode === "collapse") {
    // The wrecking ball rolls in, then the player's bomb goes off at
    // the tower's base: parts in the air, mid-collapse.
    loadScene("tower");
    showTitle = false;
    for (let i = 0; i < 150; i++) E.stepWorld(world, STEP);
    E.applyExplosion(world, 815, 738, 250, 640);
    flashes.push({ x: 815, y: 738, life: 1 });
    for (let i = 0, n = stepsOverride || 32; i < n; i++) E.stepWorld(world, STEP);
  } else if (mode === "rubble") {
    loadScene("tower");
    showTitle = false;
    for (let i = 0; i < 150; i++) E.stepWorld(world, STEP);
    E.applyExplosion(world, 815, 738, 250, 640);
    for (let i = 0, n = stepsOverride || 520; i < n; i++) E.stepWorld(world, STEP);
  } else {
    loadScene("tower");
    showTitle = true;
  }
  draw();
  updateHud();
  window.__shotReady = true;
}

// ---------- boot ----------

loadScene("tower");
selectTool("grab");
if (shotMode) {
  runShot(shotMode);
} else {
  requestAnimationFrame(frame);
}
