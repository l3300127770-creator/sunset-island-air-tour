# Sunset Island Air Tour

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/l3300127770-creator/sunset-island-air-tour/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/l3300127770-creator/sunset-island-air-tour/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A chase-view prop-plane tour over a coastal island at sunset. Fly the
circuit, thread all **6 glowing rings** in order, then bring the plane
home to **runway 09** for a graded landing (S / A / B / C / D).

## Features

- **Real flight feel** — throttle, pitch and bank with a simplified
  flight model, including **stall** behaviour when you pull too hard at
  low speed.
- **Aircraft systems** — fuel burn, hull integrity, retractable landing
  **gear** and **flaps** that change how the plane handles on approach.
- **Lit instrument panel** plus an **ALT / SPD / HDG** HUD, so altitude,
  airspeed and heading are always readable at a glance.
- **Synthesized audio** — engine, wind and feedback sounds generated in
  the browser, no audio files to load.
- **Fully offline** — plain static files. No network, no build step, no
  external assets.

## How to play

1. Press **Enter** (or click) to start.
2. Fly through the 6 glowing rings in order — the next ring is always
   highlighted.
3. After the final ring, line up with runway 09, lower gear and flaps,
   manage your speed, and touch down gently for the best grade.
4. Watch fuel and hull: hard landings, stalls and collisions cost you.
5. Your landing grade (S best, D worst) rewards a smooth touchdown on
   the runway centreline at a sensible speed — float in too fast or
   drop it in hard and the grade, and the hull, will tell you.

## Controls

| Input | Action |
|---|---|
| ↑ / ↓ | Pitch |
| ← / → or A / D | Bank / roll |
| W / S or Shift / Ctrl | Throttle up / down |
| G | Toggle landing gear |
| F | Toggle flaps |
| Space | Brake |
| P | Pause |
| M | Mute |
| Mouse (hold) | Steer toward pointer |
| Enter | Start / restart |

## Running it

Open `game/index.html` directly in a browser, or serve the folder with
any static file server, e.g.:

```sh
python3 -m http.server
# then visit http://localhost:8000/game/
```

Everything runs offline from static files.
