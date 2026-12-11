# ROADMAP — Vertex

The backlog, open questions and ideas, in rough priority order. When you finish something,
move it to `CHANGELOG.md`.

## Next up (suggested)
1. **Quests follow-ups** (the board shipped, see CHANGELOG): playtest whether 5 open quests feel like a to-do list or a
   choice; consider *timed* commissions ("deliver 4 Hexagons + 2 Cubes within 10 min") as a rarer quest kind, a way to set a
   quest aside, and quests after the Hypersphere. The bot overclicks, so Dot goals (A Cloud of Points) are easier for it.
2. **Shape milestones:** owning 10/25/50/100 of a shape gives a permanent small bonus and a visual change on the stage. There's always a next small target.
3. **Early-game pacing check:** the owner wants reveals *slower and more gradual* (discovery added; Square at ~6m, Hexagon at ~27m for the bot). Playtest whether the "Unknown form" waits feel like anticipation or like a wall. Tune in `config/reveals.json` (thresholds) and the `forms` costs in `config/skills.json`.

## Ideas for longevity (not started)
- **Resonance events:** a glowing shape occasionally drifts across the stage; tapping it gives a temporary boost. Rewards attention.
- **Codex:** a collection of every shape, node and secret discovered, with real mathematical notes. Completing pages gives small bonuses.
- **After the Hypersphere:** more 4D shapes (16-cell, 120-cell, 5-cell) or more fractals (Menger sponge, dragon curve) as optional extras.
- **Shape variants:** a rare chance for a build to come out "golden" (golden triangle or rectangle) with higher output; used in special nodes or sold for more.
- **Build queue / production plans:** a small queue per slot; saved "recipe plans" (e.g. a Hexagon chain) so automation becomes a puzzle of setting up production lines.
- **Reserves:** "keep at least N" per shape for repeat builds and auto-sell.
- **Statistics:** fastest Sphere, total Energy, longest repeat chain.

## Open questions
- Should higher shapes also *generate* lower shapes (e.g. Triangle → Lines/s)? Not tested yet.
- After the Hypersphere the game continues with endless Lattice nodes. Is a closing moment (credits, a final animation) wanted?
- How many Lattice nodes should show at once? (A full tree has 71 nodes; fog of war keeps it manageable.)
- Playtest the new pace: does the 2h–7h stretch (bot time) feel like steady discovery, or do the steep ranks feel like a wall?
- Mobile layout: the stage, Lattice and menu work on narrow screens, but haven't been designed for touch.

## Tech debt / polish
- Lattice: no pinch-zoom on touch devices. (Space recenters with a keyboard; touch has no recenter yet.)
- Stage: the glow filter is applied to whole layers. Watch performance with many instances on low-end devices.
- Number formatting is fine up to ~1e36, then switches to exponent notation. Consider `break_infinity.js` if numbers grow beyond that.
- Platform targets: PWA manifest + offline cache → Tauri (desktop) → Capacitor (mobile).
