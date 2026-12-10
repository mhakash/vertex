# Vertex

A minimalist, menu-driven incremental management game about abstract geometry.
Start with a single point; build up to the perfect Sphere — and beyond it, to the Hypersphere.

TypeScript · Vite · SVG · Web Audio. No framework.

## Run

```bash
npm install
npm run dev        # http://localhost:5173 (dev mode on automatically)
npm run build      # production build → dist/
npm run typecheck
npm run sim        # balance simulator: a bot plays headlessly and prints a timeline
npm run smoke      # browser smoke test (needs Google Chrome) → screenshots in .smoke/
```

## Controls
- Click the central point to create Dots. Build shapes from the menu on the right.
- **L**: open the Lattice (skill tree). Drag to pan, scroll to zoom, Esc to close.
- Inventory sell buttons: click = 1, Shift = 10, Alt = all.
- ∿ toggles the ambient music, ♪ mutes everything.

## Dev mode
On automatically with `npm run dev`; in production builds add `?dev` to the URL (`?dev=0` turns it off).
Press **`** (backtick) or click **DEV**: time speed/skip, instant builds, add resources, reveal all,
max the Lattice, save export/import, reset. In the console: `vertex.state`, `vertex.game`, `vertex.skip(seconds)`.

## Docs
- [AGENTS.md](./AGENTS.md): architecture, conventions, workflows, pitfalls (start here if you're developing)
- [GAME_DESIGN.md](./GAME_DESIGN.md): the game as it is now
- [ROADMAP.md](./ROADMAP.md): what's next
- [CHANGELOG.md](./CHANGELOG.md): history and the reasons behind changes
