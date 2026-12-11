# Tooling, testing and dev mode

## Commands
```bash
npm run dev        # Vite, http://localhost:5173, dev mode on. iPad: npm run dev -- --host
npm run typecheck  # tsc --noEmit (strict, noUnusedLocals/Parameters)
npm run build      # typecheck + production build → dist/
npm run sim        # balance bot plays to the Hypersphere (~20 s): timeline, quests appeared → solved, Lattice first rank → maxed, scarcity
npm run sim -- --hours 6 --verbose
npm run smoke      # headless Chrome smoke test → pass/fail + .smoke/*.png
npm run perf       # CPU per scenario (early / late stage / Lattice); --power-saver, --secs N, --headed
npm run demo       # scripted ~45 s tour with sound → .demo/vertex-demo.mp4 (needs ffmpeg)
```
- `smoke` needs Google Chrome (`playwright-core`, `channel: 'chrome'`); it starts its own Vite on a free port with a fresh profile.
- Vite 8 refuses a second dev server for the project ("command lock"): if the owner runs `npm run dev`, use `http://localhost:5173`.
- TypeScript v7 (native); `tsx` runs the scripts.
- `demo` captures frames via Chrome's screencast and taps the game's Web Audio output (init script mirrors connections to the speakers into a MediaRecorder); the tour itself is in `scripts/demo.ts`.
- `npm run perf` uses desktop Chrome and won't show iPad Safari costs (see pitfalls).

## Balance workflow
Edit `src/data/config/*.json` → `npm run sim` → compare with the targets in `GAME_DESIGN.md` §10 → update that table.
If sim results look odd, check the bot first (see pitfalls: sim bot).

## Dev mode
- Automatic under `npm run dev`; production: `?dev` (saved in localStorage; `?dev=0` off).
- Panel (` key or DEV): floating window, drag header, corner-grip resize (pointer events, touch works), – minimizes; rect in `vertex.dev.rect`.
- Contents: pause/speed 1–50×, skip +10s…+1h, instant/finish builds, add Energy/Insight/shapes, reveal all, Max/Clear Lattice, Pulse +1, Quests (open board, solve board, clear), save/export/import/log/RESET, "Lattice parts" switches and "worst frame gap" for device profiling.
- Console: `vertex.state`, `vertex.game`, `vertex.eco`, `vertex.skip(seconds)`.
