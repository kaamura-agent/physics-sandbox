// Tumbleworks v3 game shell: rendering, tools, scenes, sounds and
// the deterministic screenshot modes the entry's images are made in.
import { makeBox, makeCircle, stepWorld, explode, boxCorners } from "./engine.js";
import { SCENES } from "./scenes.js";

const W = 1280, H = 800, FLOOR_TOP = 738;
const canvas = document.getElementById("stage");
const ctx = canvas.getContext("2d");
const params = new URLSearchParams(location.search);
const shotMode = params.get("shot");

const world = { width: W, height: H, gravity: 1500, bodies: [], lastContacts: [] };
let currentScene = "tower";
let tool = "grab";
let banner = "";
let bannerUntil = 0;
let particles = [];
let flash = 0;
let audioCtx = null;
let dragBody = null, dragStart = null, dragNow = null, mouseDownAt = 0;

function stageBodies() {
  return [
    makeBox(W / 2, FLOOR_TOP + 22, W, 44, { static: true, friction: 0.9, color: "#5a4632", kind: "floor" }),
    makeBox(-18, H / 2, 36, H * 2, { static: true, color: "#00000000", kind: "wall" }),
    makeBox(W + 18, H / 2, 36, H * 2, { static: true, color: "#00000000", kind: "wall" }),
  ];
}

function loadScene(name) {
  currentScene = name;
  world.bodies = [...stageBodies(), ...SCENES[name].build()];
  particles = []; banner = "";
  for (const b of world.bodies) { b.homeX = b.x; b.homeY = b.y; b.homeAngle = b.angle; }
  document.querySelectorAll("[data-scene]").forEach((el) => el.classList.toggle("active", el.dataset.scene === name));
  updateHud();
}

function movedCount() {
  let n = 0;
  for (const b of world.bodies) {
    if (b.invMass === 0 || b.kind === "floor" || b.kind === "wall") continue;
    if (Math.hypot(b.x - b.homeX, b.y - b.homeY) > 30 || Math.abs(b.angle - b.homeAngle) > 0.3) n++;
  }
  return n;
}

function chaosLevel() {
  let energy = 0;
  for (const b of world.bodies) if (b.invMass > 0 && !b.asleep) energy += Math.hypot(b.vx, b.vy);
  return Math.min(100, Math.round(energy / 60));
}

function updateHud() {
  const parts = world.bodies.filter((b) => b.invMass > 0).length;
  document.getElementById("stat-parts").textContent = `Parts: ${parts}`;
  document.getElementById("stat-moved").textContent = `Moved: ${movedCount()}`;
  const chaos = chaosLevel();
  document.getElementById("chaos-fill").style.width = `${chaos}%`;
  document.getElementById("stat-chaos").textContent = `CHAOS ${chaos}%`;
}

function beep(freq, dur, type = "square", gain = 0.05) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch { /* sound is decoration only */ }
}

function boomSound() { beep(72, 0.35, "sawtooth", 0.12); beep(48, 0.5, "triangle", 0.1); }

function doExplode(x, y) {
  explode(world.bodies, x, y, 250, 640);
  flash = 1; boomSound();
  for (let i = 0; i < 42; i++) {
    const a = Math.random() * Math.PI * 2, sp = 90 + Math.random() * 380;
    particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, life: 1, color: ["#ffd166", "#ef476f", "#f78c6b"][i % 3] });
  }
  banner = "BOOM!"; bannerUntil = performance.now() + 900;
}

function checkStructureBanner(now) {
  const moved = movedCount();
  if (moved >= 8 && currentScene !== "car") {
    banner = `STRUCTURE DOWN! ${moved} parts moved`;
    bannerUntil = now + 1600;
  }
}

// ---------- rendering ----------
function drawBody(b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  if (b.shape === "circle") {
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2);
    ctx.fillStyle = b.color; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.stroke();
    ctx.beginPath(); ctx.arc(-b.r * 0.3, -b.r * 0.3, b.r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fill();
    if (b.label) { ctx.fillStyle = "#263238"; ctx.font = `bold ${Math.round(b.r)}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(b.label, 0, 1); }
  } else if (b.isCar) {
    ctx.fillStyle = b.color;
    ctx.fillRect(-48, -10, 96, 24);
    ctx.fillStyle = "#0d6e8f"; ctx.fillRect(-26, -30, 48, 22);
    ctx.fillStyle = "#bfefff"; ctx.fillRect(-20, -26, 18, 14); ctx.fillRect(4, -26, 16, 14);
    ctx.fillStyle = "#222"; ctx.beginPath(); ctx.arc(-28, 16, 11, 0, Math.PI * 2); ctx.arc(30, 16, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ddd"; ctx.beginPath(); ctx.arc(-28, 16, 4, 0, Math.PI * 2); ctx.arc(30, 16, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffd166"; ctx.fillRect(42, -4, 7, 8);
  } else {
    ctx.fillStyle = b.color;
    ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(0,0,0,0.32)"; ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
    if (b.kind === "brick") { ctx.strokeStyle = "rgba(0,0,0,0.18)"; ctx.beginPath(); ctx.moveTo(0, -b.h / 2); ctx.lineTo(0, b.h / 2); ctx.stroke(); }
    if (b.kind === "plank" || b.kind === "ramp") { ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.beginPath(); ctx.moveTo(-b.w / 2 + 6, 0); ctx.lineTo(b.w / 2 - 6, 0); ctx.stroke(); }
    if (b.label) { ctx.fillStyle = "#263238"; ctx.font = "bold 13px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(b.label, 0, 0); }
  }
  ctx.restore();
}

function draw(now) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#87b7d4"); sky.addColorStop(0.7, "#cfe8f3"); sky.addColorStop(1, "#e8f4d8");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (const [cx, cy, s] of [[180, 90, 46], [520, 60, 34], [980, 100, 52], [1180, 55, 28]]) {
    ctx.beginPath(); ctx.arc(cx, cy, s, 0, Math.PI * 2); ctx.arc(cx + s * 0.7, cy + 4, s * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  // Distant hills and the yard floor.
  ctx.fillStyle = "#9dbE8c"; ctx.beginPath(); ctx.ellipse(240, FLOOR_TOP + 6, 420, 60, 0, Math.PI, 0); ctx.ellipse(1020, FLOOR_TOP + 8, 460, 66, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = "#7a5c3e"; ctx.fillRect(0, FLOOR_TOP, W, H - FLOOR_TOP);
  ctx.fillStyle = "#8f6f4a"; ctx.fillRect(0, FLOOR_TOP, W, 8);
  ctx.strokeStyle = "rgba(0,0,0,0.15)";
  for (let x = 0; x < W; x += 64) { ctx.beginPath(); ctx.moveTo(x, FLOOR_TOP + 10); ctx.lineTo(x + 24, H); ctx.stroke(); }

  for (const b of world.bodies) { if (b.kind !== "wall") drawBody(b); }

  // Particles and the bomb flash.
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, 4 + p.life * 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (flash > 0) { ctx.fillStyle = `rgba(255,214,120,${flash * 0.4})`; ctx.fillRect(0, 0, W, H); }

  if (dragBody && dragStart && dragNow) {
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.moveTo(dragStart.x, dragStart.y); ctx.lineTo(dragNow.x, dragNow.y); ctx.stroke(); ctx.setLineDash([]);
  }
  if (banner && now < bannerUntil) {
    ctx.save();
    ctx.font = "bold 44px sans-serif"; ctx.textAlign = "center";
    ctx.lineWidth = 8; ctx.strokeStyle = "rgba(20,30,40,0.75)";
    const text = banner;
    ctx.strokeText(text, W / 2, 150); ctx.fillStyle = "#ffd166"; ctx.fillText(text, W / 2, 150);
    ctx.restore();
  }
  ctx.fillStyle = "rgba(20,30,40,0.72)";
  ctx.font = "15px sans-serif"; ctx.textAlign = "left";
  ctx.fillText("Drag parts to throw them · Pick a tool, click the yard to build · Bombs go boom", 16, H - 14);
}

// ---------- interaction ----------
function canvasPos(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * (W / r.width), y: (ev.clientY - r.top) * (H / r.height) };
}
function bodyAt(x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (b.invMass === 0) continue;
    if (b.shape === "circle" && Math.hypot(b.x - x, b.y - y) <= b.r + 4) return b;
    if (b.shape === "box") {
      const pts = boxCorners(b);
      if (Math.hypot(b.x - x, b.y - y) < Math.max(b.w, b.h)) {
        // Cheap inside test via local transform.
        const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
        const lx = (x - b.x) * c - (y - b.y) * s, ly = (x - b.x) * s + (y - b.y) * c;
        if (Math.abs(lx) <= b.w / 2 + 4 && Math.abs(ly) <= b.h / 2 + 4) return b;
      }
      void pts;
    }
  }
  return null;
}
function spawnAt(x, y) {
  const opts = { label: "" };
  let b = null;
  if (tool === "crate") b = makeBox(x, y, 42, 42, { color: "#c8a165", kind: "crate" });
  else if (tool === "steel") b = makeCircle(x, y, 24, { color: "#8d99ae", density: 3, kind: "wreckball", label: "●" });
  else if (tool === "plank") b = makeBox(x, y, 150, 16, { color: "#c8a165", kind: "plank" });
  else if (tool === "bouncy") b = makeCircle(x, y, 22, { color: "#ef476f", restitution: 0.75, kind: "bouncy", label: "●" });
  if (b) { b.homeX = b.x; b.homeY = b.y; world.bodies.push(b); beep(320, 0.06); updateHud(); }
  void opts;
}
canvas.addEventListener("pointerdown", (ev) => {
  const p = canvasPos(ev); mouseDownAt = performance.now();
  if (tool === "bomb") { doExplode(p.x, p.y); return; }
  if (tool === "erase") { const b = bodyAt(p.x, p.y); if (b) world.bodies.splice(world.bodies.indexOf(b), 1); updateHud(); return; }
  if (tool !== "grab") { spawnAt(p.x, p.y); return; }
  dragBody = bodyAt(p.x, p.y); dragStart = p; dragNow = p;
  if (dragBody) { dragBody.asleep = false; dragBody.sleepTimer = 0; }
});
canvas.addEventListener("pointermove", (ev) => { if (dragBody) dragNow = canvasPos(ev); });
canvas.addEventListener("pointerup", (ev) => {
  if (dragBody && dragNow) {
    const p = canvasPos(ev);
    dragBody.vx = (p.x - dragStart.x) * 5; dragBody.vy = (p.y - dragStart.y) * 5;
    dragBody.x = p.x; dragBody.y = p.y; dragBody.asleep = false;
    beep(220, 0.05);
  }
  dragBody = null; dragStart = null; dragNow = null; void mouseDownAt;
});
document.querySelectorAll("[data-tool]").forEach((el) => el.addEventListener("click", () => {
  tool = el.dataset.tool;
  document.querySelectorAll("[data-tool]").forEach((e2) => e2.classList.toggle("active", e2 === el));
}));
document.querySelectorAll("[data-scene]").forEach((el) => el.addEventListener("click", () => loadScene(el.dataset.scene)));
document.getElementById("btn-bomb").addEventListener("click", () => {
  const t = world.bodies.find((b) => b.kind === "brick");
  if (t) doExplode(t.x, FLOOR_TOP);
});
document.getElementById("btn-flip").addEventListener("click", () => {
  world.gravity = -world.gravity;
  for (const b of world.bodies) { b.asleep = false; b.sleepTimer = 0; }
  beep(520, 0.1, "sine", 0.07);
});
document.getElementById("gravity").addEventListener("input", (ev) => { world.gravity = Number(ev.target.value); });

// ---------- main loop ----------
let last = performance.now(), acc = 0;
function frame(now) {
  acc += Math.min(100, now - last); last = now;
  const dt = 1 / 60;
  while (acc >= dt * 1000) {
    stepWorld(world, dt);
    // Car self-drive: while upright and low, keep rolling right.
    for (const b of world.bodies) if (b.isCar && Math.abs(b.angle) < 0.45 && b.y > 560 && b.vx < 330) b.vx += 26;
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; p.life -= dt * 1.4; }
    particles = particles.filter((p) => p.life > 0);
    flash = Math.max(0, flash - dt * 2.4);
    acc -= dt * 1000;
  }
  checkStructureBanner(now);
  draw(now); updateHud();
  requestAnimationFrame(frame);
}

// ---------- deterministic screenshot modes ----------
function runSteps(n) { for (let i = 0; i < n; i++) stepWorld(world, 1 / 60); }
function setupShot(mode) {
  if (mode === "car") {
    loadScene("car");
    runSteps(8);
    const car = world.bodies.find((b) => b.isCar);
    // Stage the jump directly: the car leaves the ramp lip already
    // airborne, so the shot always catches it mid-flight.
    if (car) { car.x = 430; car.y = 520; car.vx = 540; car.vy = -210; car.angle = -0.16; car.asleep = false; }
    runSteps(Number(params.get("steps") ?? 26));
    banner = "CAR JUMP!"; bannerUntil = Number.MAX_SAFE_INTEGER;
  } else if (mode === "collapse") {
    loadScene("tower"); runSteps(100);
    doExplode(815, FLOOR_TOP); flash = 0.55;
    runSteps(Number(params.get("steps") ?? 30));
    banner = `STRUCTURE DOWN! ${movedCount()} parts moved`; bannerUntil = Number.MAX_SAFE_INTEGER;
  } else if (mode === "rubble") {
    loadScene("tower"); runSteps(100);
    doExplode(815, FLOOR_TOP); flash = 0;
    runSteps(220);
    // A second blast finishes what the first one started, so the
    // rubble shot shows the settled result, not a half-standing tower.
    doExplode(790, FLOOR_TOP); flash = 0;
    runSteps(Number(params.get("steps") ?? 420));
    banner = `STRUCTURE DOWN! ${movedCount()} parts moved`; bannerUntil = Number.MAX_SAFE_INTEGER;
  } else {
    loadScene("tower"); runSteps(100);
    // A ball mid-roll on the ramp gives the cover its motion.
    const ball = world.bodies.find((b) => b.kind === "wreckball");
    if (ball) { ball.asleep = false; ball.vx = 130; ball.vy = 40; }
    runSteps(14);
  }
  draw(performance.now()); updateHud();
  window.__shotReady = true;
}

loadScene("tower");
if (shotMode) setupShot(shotMode);
else requestAnimationFrame(frame);
