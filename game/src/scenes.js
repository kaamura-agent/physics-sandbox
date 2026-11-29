"use strict";
/*
 * Tumbleworks scenes: the prebuilt constructions that show what the
 * sandbox can do. Every scene is plain engine bodies - towers, ramps,
 * a car - so the player can smash, rebuild and remix them freely.
 */

const STAGE_W = 1280, STAGE_H = 800, FLOOR_Y = 756;

function addStage(E, world) {
  // Keep every part inside the stage even if a hard squeeze shoves
  // one through a seam for a step (the engine clamps to these).
  world.bounds = { minX: 2, maxX: STAGE_W - 2, maxY: FLOOR_Y - 6 };
  // Ground and side walls as static boxes.
  E.addBody(world, E.makeBox(STAGE_W / 2, FLOOR_Y + 22, STAGE_W + 80, 44,
    { isStatic: true, material: "ground", friction: 0.9 }));
  E.addBody(world, E.makeBox(-18, STAGE_H / 2, 36, STAGE_H * 2,
    { isStatic: true, material: "ground" }));
  E.addBody(world, E.makeBox(STAGE_W + 18, STAGE_H / 2, 36, STAGE_H * 2,
    { isStatic: true, material: "ground" }));
}

function buildTower(E, world) {
  addStage(E, world);
  const baseX = 860;
  // Two columns of bricks with plank lintels: a little castle tower.
  // A cursor walks up the tower so every part rests exactly on the one
  // below it - no overlaps, no gaps, so the tower stands until hit.
  let cursor = FLOOR_Y;
  for (let level = 0; level < 4; level++) {
    E.addBody(world, E.makeBox(baseX - 64, cursor - 20, 48, 40, { material: "brick" }));
    E.addBody(world, E.makeBox(baseX + 64, cursor - 20, 48, 40, { material: "brick" }));
    cursor -= 40;
    E.addBody(world, E.makeBox(baseX, cursor - 8, 180, 16, { material: "wood" }));
    cursor -= 16;
  }
  E.addBody(world, E.makeBox(baseX - 40, cursor - 20, 36, 40, { material: "brick" }));
  E.addBody(world, E.makeBox(baseX + 40, cursor - 20, 36, 40, { material: "brick" }));
  cursor -= 40;
  E.addBody(world, E.makeBox(baseX, cursor - 7, 150, 14, { material: "wood" }));
  cursor -= 14;
  E.addBody(world, E.makeCircle(baseX, cursor - 24, 24, { material: "gold", restitution: 0.45 }));
  // A ramp on the left, sloping down toward the tower, with a heavy
  // wrecking ball poised at its top. The lane between the ramp and
  // the tower is kept clear so the ball arrives at full speed.
  E.addBody(world, E.makeBox(280, 636, 480, 18,
    { isStatic: true, material: "ramp", angle: 0.22, friction: 0.25 }));
  E.addBody(world, E.makeBox(110, 693, 24, 130, { isStatic: true, material: "ramp" }));
  E.addBody(world, E.makeCircle(110, 556, 40, { material: "wreck", density: 5, friction: 0.3 }));
  // Loose props wait on the far side of the tower.
  E.addBody(world, E.makeCircle(1090, FLOOR_Y - 20, 20, { material: "rubber", restitution: 0.7 }));
  E.addBody(world, E.makeBox(1150, FLOOR_Y - 15, 64, 30, { material: "crate" }));
  E.addBody(world, E.makeBox(1150, FLOOR_Y - 45, 52, 28, { material: "crate" }));
}

function buildPyramid(E, world) {
  addStage(E, world);
  const cx = 640, size = 46;
  for (let row = 0; row < 6; row++) {
    const n = 6 - row;
    const y = FLOOR_Y - size / 2 - row * (size + 1);
    for (let i = 0; i < n; i++) {
      const x = cx + (i - (n - 1) / 2) * (size + 2);
      E.addBody(world, E.makeBox(x, y, size, size, { material: "brick" }));
    }
  }
  E.addBody(world, E.makeCircle(cx, FLOOR_Y - 6 * (size + 1) - 26, 25,
    { material: "gold", restitution: 0.45 }));
  // Bowling balls on both sides, ready to roll in.
  E.addBody(world, E.makeCircle(120, FLOOR_Y - 26, 26, { material: "wreck", density: 2.6 }));
  E.addBody(world, E.makeCircle(1160, FLOOR_Y - 26, 26, { material: "wreck", density: 2.6 }));
  E.addBody(world, E.makeCircle(240, FLOOR_Y - 16, 16, { material: "rubber", restitution: 0.75 }));
}

function buildCar(E, world) {
  addStage(E, world);
  // A long launch ramp, a gap, and a crate landing zone.
  E.addBody(world, E.makeBox(300, 470, 560, 20,
    { isStatic: true, material: "ramp", angle: 0.30, friction: 0.15 }));
  E.addBody(world, E.makeBox(905, 668, 330, 20,
    { isStatic: true, material: "ramp", angle: 0.10, friction: 0.4 }));
  // The car: one body, drawn as a car with cabin and wheels, so it
  // holds together down the ramp and through the jump.
  const carX = 130, carY = 388;
  const car = E.addBody(world, E.makeBox(carX, carY, 124, 34,
    { material: "carbody", density: 0.8, friction: 0.55 }));
  car.vx = 130;
  // Crates stacked in the landing zone.
  for (let i = 0; i < 2; i++) {
    E.addBody(world, E.makeBox(1120, FLOOR_Y - 21 - i * 43, 56, 42, { material: "crate" }));
  }
  E.addBody(world, E.makeBox(1180, FLOOR_Y - 21, 56, 42, { material: "crate" }));
  E.addBody(world, E.makeCircle(1060, FLOOR_Y - 18, 18, { material: "rubber", restitution: 0.7 }));
}

function buildDominoes(E, world) {
  addStage(E, world);
  // A winding run of dominoes with a starter slope and a prize bell.
  for (let i = 0; i < 16; i++) {
    const x = 190 + i * 52;
    const y = FLOOR_Y - 44;
    E.addBody(world, E.makeBox(x, y, 12, 88, { material: "domino", friction: 0.35 }));
  }
  E.addBody(world, E.makeBox(120, FLOOR_Y - 120, 150, 14,
    { isStatic: true, material: "ramp", angle: 0.22, friction: 0.2 }));
  E.addBody(world, E.makeCircle(70, FLOOR_Y - 190, 18, { material: "wreck", density: 2.4 }));
  E.addBody(world, E.makeCircle(1120, FLOOR_Y - 30, 30, { material: "gold", restitution: 0.5 }));
  E.addBody(world, E.makeBox(1120, FLOOR_Y - 66, 70, 12, { material: "wood" }));
}

const TWScenes = { buildTower, buildPyramid, buildCar, buildDominoes, addStage, FLOOR_Y, STAGE_W, STAGE_H };
window.TWScenes = TWScenes;
