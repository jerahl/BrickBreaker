# BrickBreaker

A web-based brick breaker game built with vanilla HTML5 Canvas and JavaScript —
no build step, no dependencies. Just open it in a browser.

## Play

Open `index.html` in any modern browser, or serve the folder:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Controls

| Action | Keys |
| ------ | ---- |
| Move paddle | **Mouse**, **← / →**, or **A / D** |
| Launch ball | **Space** or **Click** |
| Pause | **P** |

Touch controls are supported on mobile (drag to move, tap to launch).

## Features

- **Randomized level generation** — each level picks from several patterns
  (full, checker, pyramid, diamond, gaps, columns, fully random) with brick
  count, durability, and layout scaling up as you progress.
- **Multi-hit bricks** — tougher bricks (color-coded by remaining hit points)
  appear on higher levels.
- **Power-ups** (catch the good drops):
  - **WIDE** — widens the paddle
  - **MULTI** — splits into extra balls
  - **SLOW** — slows the ball down
  - **+LIFE** — extra life
  - **LASER** — paddle auto-fires lasers at the bricks
  - **CATCH** — ball sticks to the paddle so you can re-aim
- **Power-downs** (avoid these):
  - **SHRINK** — shrinks the paddle
  - **FAST** — speeds the ball up
  - **REVERSE** — reverses your controls
- Timed effects show a live countdown chip in the corner.
- Score, lives, level, and a persisted **best score** (saved in `localStorage`).
- Particle effects, score bonuses, and a level-clear bonus.

## Files

- `index.html` — markup, HUD, and overlay screens
- `style.css` — styling
- `game.js` — all game logic (entities, level generation, physics, rendering)
