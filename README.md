[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/meviusorg5799/racing-game-dec3/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/meviusorg5799/racing-game-dec3/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# Lagoon Loop Grand Prix

Entry for the make.fun bounty [Make the best racing game](https://make.fun/bounty/best-racing-game-20261202-2000).

A complete top-down 2D circuit racer in plain canvas + ES modules — no libraries,
no build step, no network. You start last of six on the Lagoon Loop: a long pit
straight, a fast eastern sweeper, a tight hairpin, an S-chicane and a final kink.
Three laps against five AI rivals who brake for corners, take different lines,
scrape paint and rubber-band gently so the field stays close all race.

## How to play

- **Drive:** ↑ ↓ ← → or WASD (accelerate / brake / reverse / steer)
- **Drift:** hold SPACE into a corner — tyre marks and smoke included
- **Pause:** P or Esc · **Sound:** M
- **Mouse:** click the buttons; hold the button while racing to steer toward the pointer
- Brake early for the hairpin, keep it on the tarmac (grass is slow), and watch the
  minimap bottom-left. Lap counter, position, race/lap times and speed (km/h) are
  always on screen.

Run it locally: `node serve.ts`, then open http://localhost:8080

## Layout

- `game/` — the game: `index.html` plus `src/` split by job (track geometry, car
  physics, AI drivers, race rules, input, audio, renderer, screenshot staging, boot)
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to the output and
  writes `dossier.json` with the vendored make.fun library
- `screenshots/` — real browser renders of the game (cover first)
