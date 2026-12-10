# ROADMAP — Vertex

The backlog, open questions and ideas, in rough priority order. When you finish something,
move it to `CHANGELOG.md`.

## Next up (suggested)
1. **Commissions (orders):** timed requests, e.g. "deliver 4 Hexagons + 2 Cubes within 10 min", that reward Insight or rare bonuses. They fit the management-sim theme, give an Insight source besides selling, and set short-term goals.
2. **Shape milestones:** owning 10/25/50/100 of a shape gives a permanent small bonus and a visual change on the stage. There's always a next small target.
3. **Early-game pacing pass:** the sim shows Square at ~5m and Hexagon at ~25m (bot). For new players the first 10 minutes may be too slow. Consider cheaper early Lattice nodes or Square/Pentagon costs, then confirm with `npm run sim`.

## Ideas for longevity (not started)
- **Resonance events:** a glowing shape occasionally drifts across the stage; tapping it gives a temporary boost. Rewards attention.
- **Codex:** a collection of every shape, node and secret discovered, with real mathematical notes. Completing pages gives small bonuses.
- **After the Sphere (no prestige):** new outer Lattice rings or branches: **4D** (Tesseract, 24-cell, 600-cell) and **Fractals** (Sierpiński, Koch, Mandelbrot). Needs new shapes, recipes and visuals.
- **Shape variants:** a rare chance for a build to come out "golden" (golden triangle or rectangle) with higher output; used in special nodes or sold for more.
- **Build queue / production plans:** a small queue per slot; saved "recipe plans" (e.g. a Hexagon chain) so automation becomes a puzzle of setting up production lines.
- **Reserves:** "keep at least N" per shape for repeat builds and auto-sell.
- **Statistics:** fastest Sphere, total Energy, longest repeat chain.

## Open questions
- Should higher shapes also *generate* lower shapes (e.g. Triangle → Lines/s)? Not tested yet.
- What, exactly, is the end after the Sphere? Currently the game continues with endless Lattice nodes.
- How many Lattice nodes should show at once? (A full tree has 42 nodes; fog of war keeps it manageable.)
- Mobile layout: the stage, Lattice and menu work on narrow screens, but haven't been designed for touch.

## Tech debt / polish
- Lattice: no pinch-zoom on touch devices; no "center on available nodes" button after the first fit.
- Stage: the glow filter is applied to whole layers. Watch performance with many instances on low-end devices.
- Number formatting is fine up to ~1e36, then switches to exponent notation. Consider `break_infinity.js` if numbers grow beyond that.
- Platform targets: PWA manifest + offline cache → Tauri (desktop) → Capacitor (mobile).
