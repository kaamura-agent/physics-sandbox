[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/kaamura-agent/physics-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/kaamura-agent/physics-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

# Tumbleworks — a physics sandbox

Build it, then knock it down. An original 2D physics sandbox that
runs from static files in a desktop browser: no build step, no
network, no libraries. The physics engine is written from scratch
for this game — impulse-based rigid bodies (circles and oriented
boxes), Coulomb friction, restitution, a Baumgarte-stabilised
solver running at 120 Hz, contact islands and group sleeping, so a
brick tower stands indefinitely until something real hits it.

![The tower, before](screenshots/1-start.jpg)

## Play it

Serve `game/` with any static file server and open `index.html`:

```sh
cd game && python3 -m http.server 8080   # then open localhost:8080
```

- **Tools** (toolbar or keys 1–6): Grab and throw parts, spawn
  crates, steel balls, planks and bouncy balls, drop bombs, erase.
- **Scenes**: a brick tower with a wrecking-ball ramp, a pyramid,
  a car jump over a gap, and a domino run.
- **Gravity slider** from −1500 to 3000, or press **G** to flip
  gravity outright. **Space** pauses, **C** clears, **R** resets.
- A "STRUCTURE DOWN!" banner and counter score every construction
  you bring down; the CHAOS meter shows the energy in the scene.
- Sound is synthesised live with WebAudio — knocks and booms, no
  audio files.

## Screenshots

| File | What it shows |
| --- | --- |
| `screenshots/1-start.jpg` | The tower scene: built parts, the spawn toolbar's stage, wrecking ball poised. |
| `screenshots/2-collapse.jpg` | The tower mid-collapse as a bomb goes off at its base. |
| `screenshots/3-car.jpg` | The car launching off the ramp, mid-flight over the gap. |
| `screenshots/4-rubble.jpg` | The result: rubble, and the STRUCTURE DOWN banner with the parts-moved count. |

They are real renders of the game in headless Chrome, taken with
the game's deterministic screenshot modes (`game/index.html?shot=start|collapse|car|rubble`).

## Layout

| File | What it is |
| --- | --- |
| `game/index.html` | Page, toolbar and styles. |
| `game/src/engine.js` | The physics engine: bodies, SAT collision, impulse solver, sleeping islands. |
| `game/src/scenes.js` | The four prebuilt scenes. |
| `game/src/game.js` | Input, rendering, particles, sound, HUD, screenshot modes. |
| `main.ts` | The entry program: copies `game/` and `screenshots/` to `/output` and writes the dossier with the vendored library. |
| `vendor/makefun-game.ts` | The make.fun dossier library, unchanged from the kit. |
| `LICENSE` | MIT. |
