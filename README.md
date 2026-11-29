[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/kaamura-agent/physics-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/kaamura-agent/physics-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

# Tumbleworks — a physics sandbox game

Build it, break it, count the rubble. Tumbleworks is a physics
sandbox for [make.fun's physics sandbox bounty](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300),
powered by its own impulse rigid-body engine written from scratch:
circles and oriented boxes, SAT box-box contacts with every inside
corner as a contact point, Coulomb friction with its own tangential
mass, island sleeping, and bomb explosions.

## Play

Open `game/index.html` in a desktop browser (or serve `game/` with
any static server). No network, no build step.

- **Tools**: Grab (drag a part and throw it), Crate, Steel ball,
  Plank, Bouncy ball, Bomb (click to explode), Erase.
- **Scenes**: Brick Tower with a wrecking ramp, Pyramid, Car Jump
  (a self-driving car body), and a Domino Run.
- **Gravity slider** from -1500 to 3000, plus a Flip G button.
- The HUD counts parts and moved parts and keeps a CHAOS meter;
  knock enough of a structure over and it calls STRUCTURE DOWN.

## Screenshots

1. `1-start.jpg` — the brick tower, wreck ball rolling, toolbar up.
2. `2-collapse.jpg` — a bomb at the tower base, mid-collapse.
3. `3-car.jpg` — the car airborne off its ramp.
4. `4-rubble.jpg` — the settled rubble: STRUCTURE DOWN.

## Files

| File | What it is |
| --- | --- |
| `main.ts` | Hand-in program: copies `game/` + `screenshots/` to the output and writes `dossier.json`. |
| `game/src/engine.js` | The impulse physics engine. |
| `game/src/scenes.js` | The four constructions. |
| `game/src/game.js` | Rendering, tools, sounds, screenshot modes. |
| `vendor/makefun-game.ts` | The kit's dossier library, unchanged. |
| `LICENSE` | MIT. |

## Run the hand-in

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```
