# Vertex

A minimalist incremental management game about abstract geometry. Start with a single point and build upward.

## Run

```bash
npm install
npm run dev        # http://localhost:5173 (dev mode on automatically)
npm run build      # production build -> dist/
npm run typecheck
npm run sim        # balance simulator: a bot plays headlessly and prints a timeline
npm run sim -- --hours 6 --verbose
```

## Dev mode

- Enabled automatically under `npm run dev`.
- In a production build, open the game with `?dev`. The setting is saved, and `?dev=0` turns it off.
- Press **`** (backtick) or click **DEV** to open the panel. You can:
  - pause the game or set the speed (1× / 2× / 5× / 10× / 50×)
  - skip time (+10s / +1m / +10m / +1h), simulated without sound or animation
  - turn on instant builds or finish the current builds
  - add Energy, Insight or shapes
  - reveal everything, prove all theorems, or add a Pulse level
  - save, export or import a save, log the state, or reset
- Console: `vertex.state`, `vertex.game`, `vertex.eco`, `vertex.skip(seconds)`

## Structure

```
src/
  data/    shapes, theorems, reveal rules (balance numbers live here)
  core/    game state, loop logic, economy formulas, save/load, events
  render/  SVG stage (animated shapes), geometry helpers
  ui/      HUD, inventory, constructor, tabs
  audio/   Web Audio synth (procedural, pentatonic)
  dev/     dev tools panel
scripts/
  sim.ts   balance simulator
```

See `GAME_DESIGN.md` for the design.
