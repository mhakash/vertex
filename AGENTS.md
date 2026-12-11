# AGENTS.md — Vertex

Browser incremental game about abstract geometry: click a point for Dots, build shapes (Line → … → Platonic solids → Sphere → fractals, 4D polytopes → **Hypersphere**, the end goal) in limited build slots. Shapes make **Energy**; selling gives **Insight ◇**; the radial skill tree **the Lattice** sells gradual upgrades; a **Quests** board (opened in the Lattice) sets tasks with small rewards. SVG art, procedural Web Audio. TypeScript + Vite, vanilla DOM + SVG, no framework.

## Owner decisions (don't reverse without asking)
- Browser first (later PWA → Tauri → Capacitor). One dark theme, thin glowing strokes, abstract geometry.
- Menu-based: players never draw; the stage animates and is tappable (small bonuses).
- Recipes use logical shape counts; only Energy costs scale with number owned.
- Constant scarcity; many small gradual ranks, no big multipliers. **Lattice ranks stay expensive.**
- Active play only (paused when hidden, no offline gains). **No prestige.**
- Reveal features gradually, never all at once.
- Soothing sound: ~200–900 Hz, sine, soft attacks, no constant drones.
- Power saver: manual ⚡ button; defaults on for touch devices until the player chooses. Never auto-switch on battery.
- A dev mode must always exist. Pre-release: no save migrations (bump the key in `core/save.ts`, add old to `OLD_KEYS`).

## Commands
`npm run dev` (:5173; if the owner's server is running, use it, Vite won't start a second) · `typecheck` · `build` · `sim` · `smoke` · `perf`

**Before committing:** `npm run typecheck` + `npm run smoke` (check `.smoke/*.png` after visual changes); `npm run sim` if balance/economy changed; `npm run perf` if rendering changed.

## Core rules
- `GameState` is the single source of truth; mutate only through `Game` methods; side effects subscribe to `game.events`.
- `core/` and `data/` stay DOM-free (the simulator runs them in Node).
- Every balance number lives in `src/data/config/*.json` (loader validates; document in `config/README.md`). Prefer data fields/effect kinds over `if (id === 'x')`.
- Changing `s.skills` requires `s.skillRev++`.
- TS strict, no unused locals/params. DOM writes only on change (`setText`, `classList.toggle`). Comments explain *why*. Imperative commit messages.

## Reference docs (read the one your task touches)
| Doc | Read when |
|---|---|
| [docs/architecture.md](docs/architecture.md) | file map, data flow, main loop, economy formulas, discovery, reveals, sounds |
| [docs/lattice.md](docs/lattice.md) | skill tree data, effects, research, camera/input |
| [docs/stage.md](docs/stage.md) | stage animation, geometry, **adding a shape** |
| [docs/tooling.md](docs/tooling.md) | command flags, smoke/perf/sim details, balance workflow, dev mode |
| [docs/pitfalls.md](docs/pitfalls.md) | **before any visual, layout, iPad, audio or sim change** |
| [GAME_DESIGN.md](GAME_DESIGN.md) · [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) | design and targets · backlog · history and reasons |

Keep these docs current when you change architecture or conventions; put detail in the matching doc, not here.
