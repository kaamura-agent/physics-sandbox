// Tumbleworks v3 scenes: four ready-made constructions that show
// off the engine — a brick tower with a wrecking ramp, a pyramid,
// a car jump, and a domino run. Each returns fresh dynamic bodies;
// the stage itself (floor and walls) is added by the game shell.
import { makeBox, makeCircle } from "./engine.js";

const BRICK = "#c96f4a";
const BRICK2 = "#d98a5a";
const WOOD = "#c8a165";
const STEEL = "#8d99ae";
const GOLD = "#f2c14e";
const RUBBER = "#ef476f";

export function towerScene() {
  const bodies = [];
  const baseX = 815, floorY = 738;
  // Four storeys: two upright bricks with a plank lintel on top.
  for (let level = 0; level < 4; level++) {
    const y = floorY - 20 - level * 56;
    bodies.push(makeBox(baseX - 64, y, 48, 40, { color: level % 2 ? BRICK : BRICK2, kind: "brick" }));
    bodies.push(makeBox(baseX + 64, y, 48, 40, { color: level % 2 ? BRICK2 : BRICK, kind: "brick" }));
    bodies.push(makeBox(baseX, y - 28, 180, 16, { color: WOOD, kind: "plank" }));
  }
  const topY = floorY - 20 - 4 * 56 - 8;
  bodies.push(makeCircle(baseX, topY - 18, 17, { color: GOLD, density: 1.4, kind: "goldball", label: "★" }));
  // Wrecking ramp to the left of the tower, heavy ball on its pad.
  bodies.push(makeBox(430, 640, 480, 18, { static: true, angle: 0.22, color: "#6c757d", kind: "ramp" }));
  bodies.push(makeBox(228, 512, 54, 14, { static: true, color: "#6c757d", kind: "pad" }));
  bodies.push(makeCircle(228, 512 - 14 - 26, 26, { color: STEEL, density: 3.2, kind: "wreckball", label: "●" }));
  // A few loose crates waiting to be thrown at things.
  bodies.push(makeBox(120, floorY - 21, 42, 42, { color: WOOD, kind: "crate" }));
  bodies.push(makeBox(120, floorY - 63, 42, 42, { color: WOOD, kind: "crate" }));
  return bodies;
}

export function pyramidScene() {
  const bodies = [];
  const floorY = 738, cx = 640;
  const rows = 6;
  for (let row = 0; row < rows; row++) {
    const count = rows - row;
    const y = floorY - 21 - row * 43;
    for (let i = 0; i < count; i++) {
      const x = cx + (i - (count - 1) / 2) * 46;
      bodies.push(makeBox(x, y, 42, 42, { color: row % 2 ? BRICK : BRICK2, kind: "brick" }));
    }
  }
  bodies.push(makeCircle(cx, floorY - 21 - rows * 43 - 16, 16, { color: GOLD, density: 1.3, kind: "goldball", label: "★" }));
  bodies.push(makeCircle(180, floorY - 30, 30, { color: RUBBER, restitution: 0.72, kind: "bouncy", label: "●" }));
  bodies.push(makeCircle(1100, floorY - 24, 24, { color: STEEL, density: 2.6, kind: "wreckball", label: "●" }));
  return bodies;
}

export function carJumpScene() {
  const bodies = [];
  const floorY = 738;
  // Launch ramp on the left, landing crates on the right.
  bodies.push(makeBox(210, 668, 340, 18, { static: true, angle: -0.20, color: "#6c757d", kind: "ramp" }));
  bodies.push(makeBox(60, 724, 130, 28, { static: true, color: "#6c757d", kind: "pad" }));
  for (let i = 0; i < 3; i++) {
    bodies.push(makeBox(980 + (i % 2) * 48, floorY - 21 - Math.floor(i / 2) * 43, 42, 42, { color: WOOD, kind: "crate" }));
  }
  bodies.push(makeBox(1080, floorY - 21, 42, 42, { color: BRICK, kind: "brick" }));
  bodies.push(makeBox(1080, floorY - 63, 42, 42, { color: BRICK2, kind: "brick" }));
  // The car is a single sturdy body, painted in the renderer, with a
  // self-drive assist handled by the game shell while it is upright.
  const car = makeBox(90, 660, 96, 34, { color: "#118ab2", density: 1.6, friction: 0.8, kind: "car", label: "CAR" });
  car.isCar = true;
  bodies.push(car);
  return bodies;
}

export function dominoScene() {
  const bodies = [];
  const floorY = 738;
  for (let i = 0; i < 11; i++) {
    bodies.push(makeBox(180 + i * 74, floorY - 42, 16, 84, { color: i % 2 ? "#06d6a0" : "#118ab2", kind: "domino" }));
  }
  bodies.push(makeCircle(96, floorY - 26, 26, { color: STEEL, density: 3, kind: "wreckball", label: "●" }));
  bodies.push(makeBox(1060, floorY - 20, 120, 40, { color: GOLD, kind: "crate", label: "GOAL" }));
  return bodies;
}

export const SCENES = {
  tower: { title: "Brick Tower", build: towerScene },
  pyramid: { title: "Pyramid", build: pyramidScene },
  car: { title: "Car Jump", build: carJumpScene },
  dominoes: { title: "Domino Run", build: dominoScene },
};
