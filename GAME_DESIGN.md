# VERTEX — Game Design (current state, v0.3)

> *Everything begins with a single point.*

This document describes the game **as it is now**. Future plans are in `ROADMAP.md`;
history and reasons for changes are in `CHANGELOG.md`. Numbers here are copied from
`src/data/config/*.json`. If you change the data, update the tables.

---

## 1. Pitch
**Vertex** is a minimalist, menu-driven incremental management game about abstract geometry.
You click a single point to create **Dots**. You then **build** ever more complex shapes
(Line → Triangle → … → Platonic solids → Circle → **Sphere**) using a small number of
**build slots**. The core management question is always the same: keep a shape (income),
build it into something bigger (progress), sell it (Insight), or spend it on the
**Lattice** (permanent upgrades)?

## 2. Pillars
1. **Menu-based building.** You buy and build from menus; you never draw. The stage is a living, clickable picture of what you own.
2. **Shapes are currency.** Recipes and upgrades cost Energy *and* shapes. Recipe amounts follow real geometry.
3. **Limited capacity.** Build slots (1 → 5) and build time are the main bottleneck. Triangles are wanted by almost everything.
4. **Manual → automated.** Clicking early; slots that repeat their last build, Pulse and more slots later.
5. **Scarcity.** There's always something to spend on. Upgrades are gradual (many small ranks).
6. **Gradual reveal.** The screen starts nearly empty; every system appears when it becomes relevant.
7. **Active play only.** No offline progress; the game pauses when the tab is hidden.
8. **One theme.** Abstract geometry and real mathematics throughout, calm and beautiful.
9. **End goal, no prestige.** Build the Sphere. Endless Lattice nodes give long-term goals afterwards.

## 3. Resources
| Resource | Role | Sources | Sinks |
|---|---|---|---|
| **Energy (E)** | Main currency | Shape production; sparks (1 + 2% of income); tapping shapes | Builds, Pulse, Tempo, Lattice |
| **Insight ◇** | Upgrade currency | Selling shapes; passive gain (Lattice: Contemplation, Induction, Babel) | Lattice |
| **Shapes** | Producers + ingredients | Clicking (Dots), Pulse (Dots), building | Recipes, Lattice, selling |

**Dots produce no Energy.** They are pure material; otherwise Energy becomes unlimited.

## 4. Shapes
Energy cost = `Base E × Growth^owned` (× Lattice cost reductions). Ingredient counts are fixed.

| Shape | Group | Recipe | Base E | Growth | Build | E/s | Sell ◇ |
|---|---|---|---|---|---|---|---|
| Dot | origin | click / Pulse | — | — | — | 0 | — |
| Line | plane | 2 Dots | 6 | 1.10 | 3s | 0.5 | 1 |
| Triangle | plane | 3 Lines | 35 | 1.10 | 6s | 2.2 | 3 |
| Square | plane | 2 Triangles | 180 | 1.11 | 10s | 8 | 7 |
| Pentagon | plane | Square + Triangle ("house") | 1.2K | 1.12 | 15s | 22 | 11 |
| Hexagon | plane | 6 Triangles | 3.5K | 1.12 | 20s | 45 | 24 |
| Tetrahedron | solid | 4 Triangles (faces) | 7K | 1.13 | 25s | 40 | 15 |
| Cube | solid | 6 Squares | 30K | 1.14 | 40s | 140 | 50 |
| Octahedron | solid | 8 Triangles | 50K | 1.14 | 45s | 100 | 32 |
| Icosahedron | solid | 20 Triangles | 180K | 1.15 | 70s | 280 | 85 |
| Dodecahedron | solid | 12 Pentagons | 600K | 1.15 | 90s | 500 | 160 |
| Circle | limit | Dot (center) + Line (radius) + 6 Hexagons | 1M | 1.16 | 100s | 600 | 170 |
| **Sphere** | limit | Circle + one of each Platonic solid | 4M | 1.30 | 300s | 5000 | — |

- A shape is revealed once each of its ingredients has been built at least once.
- The Sphere (the end goal) is revealed early, after the first Tetrahedron, so the player has a target.
- Building the first Sphere shows "✦ The Perfect Sphere is complete ✦".

## 5. Construction
- Every build occupies one **slot** for its build time. Ingredients and Energy are paid **when the build starts**. Cancelling gives a full refund.
- Slots: 1 at the start; +1 each from the Lattice nodes Parallel Postulate, Tessellation, Symmetry Group and Platonic Ideal (max 5).
- **Repeat (⟲)**, unlocked by the Automaton node: a slot rebuilds its last shape whenever it can afford to.
- Build speed = Tempo × (1 + Lattice build speed).

## 6. Generators (repeatable Energy sinks)
| Generator | Effect per level | Cost |
|---|---|---|
| **Pulse** | +0.5 Dots/s (× Lattice pulse bonuses) | 15 × 1.85^level |
| **Tempo** | +10% build speed | 500 × 2.6^level |

## 7. The Lattice (skill tree)
A full-screen radial tree that grows out from the Origin (✳ Lattice button or the **L** key).
- **Move:** drag (mouse or touch), or WASD / arrow keys (smooth). The wheel (or +/−) zooms toward the cursor; **Space** recenters.
  *Screen-edge panning with no mouse drag was tried and rejected by the owner: keep drag.*
- Selecting a node opens its **detail card right beside the node** (right, else left; above/below on phones). The card follows
  the node as the camera moves, and the camera nudges itself if the card wouldn't fit. **Esc** closes the card, then the Lattice.

- **53 nodes** in 7 branches; most have **5 ranks**; **6 endless nodes (∞)** sit at the outer edge as long-term sinks. That's 170 finite ranks in total.
- **Costs** per rank = `base × growth^rank` for each component: **Energy + Insight + Shapes** (consumed).
- **Proving takes time**, one rank at a time, like a build: costs are paid up front (Cancel refunds everything).
  Default `3s + 4s × (ring − 1)`, ×1.15 per rank owned, max 120s; discovery nodes are set individually (Closure 6s … Perfection 120s).
  While proving, the node's ring fills, a dashed scaffold turns, its shape's outline draws itself, energy flows in along
  its edges and a countdown shows above it; on completion it ripples out. The ✳ Lattice button shows the countdown and a
  progress bar, so research is visible with the Lattice closed. *Why: the owner wanted upgrades to feel "constructed", like shapes.*
- **Fog of war:** nodes you've bought and nodes you can buy are shown; nodes one step further appear as "?"; the rest are hidden. A node that mentions a shape you haven't discovered yet (icon, cost or bonus) stays hidden, so the Lattice never spoils a shape.
- **Stacking:** bonuses of the same kind add up; different kinds multiply (shape × group × all × synergy).

**Forms** (right) — *discovery*: one node per shape after the Line, winding outward in tier order:
Closure (Triangle) → Right Angle (Square) → Five-fold (Pentagon) → Six Around One (Hexagon) → Depth (Tetrahedron) →
Volume (Cube) → Mirror (Octahedron) → Crowded Corners (Icosahedron) → Quintessence (Dodecahedron) → Endless Sides (Circle) →
Perfection (Sphere). Each has 1 rank. It shows a "?" and a riddle-like name until proven; then it takes the shape's name and icon.

**Construction** (top): Automaton (repeat) · Compass & Straightedge, Triangulation, Calculus (+8/8/10% build speed per rank) ·
Parallel Postulate, Tessellation, Symmetry Group, Platonic Ideal (+1 slot each) · Clockwork ∞ (+4% speed)

**Plane** (upper right): Euclid, Pythagoras, Cartesian Plane, Golden Ratio φ, Honeycomb (+30% to Line/Triangle/Square/Pentagon/Hexagon
output per rank) · Thales' Theorem (−6% flat shape build cost) · Wallpaper Groups (+10% all flat shapes) · Infinite Plane ∞ (+5%)

**Solids** (lower right): Euler's Formula (+20% all solids) · Duality (+3% solid output per solid type owned) ·
Elements Fire/Earth/Air/Water/Aether (+40% Tetrahedron/Cube/Octahedron/Icosahedron/Dodecahedron) · Higher Dimensions ∞ (+5%)

**Limits** (bottom): π (+40% Circles) · The Limit (+8% everything) · Music of the Spheres (after the Sphere; +50% Spheres,
+1% everything per shape type owned) · Asymptote ∞ (+3% everything)

**Insight** (lower left): Dissolution (+15% sell value) · Contemplation (+1.2 ◇/min) · Conservation (−4% all build
costs) · Axiomatic Method (−5% Lattice costs) · Proof by Induction (+3 ◇/min) · Library of Babel ∞

**Origin** (upper left): Point Density (+1 Dot per spark, 4 ranks) · Rhythm, Fibonacci (+20/30% Pulse) · Resonance
(+50% tap Energy) · Static Charge (+1% income per spark) · Harmonic Series (+100% tap, +1% spark) · Zeno's Paradox ∞ (+10% Pulse)

## 8. Gradual reveal and discovery
Every shape after the Line goes through three stages:
1. **Hidden.**
2. **Sensed:** once you've built enough of the previous tier, a dashed **"Unknown form"** row appears in the build menu
   (clicking it opens the Lattice at the right node), and its discovery node appears in the **Forms** branch.
3. **Discovered:** prove the node (Energy, later Insight, and shapes) → the shape gets its name and icon and becomes buildable.

*Why: the owner felt reveals came too fast; making each form a mystery you have to work for keeps discovery meaningful.*

Order and thresholds (lifetime builds): Line at **10 Dots** (free, no discovery) → Lattice at 3 Lines → Pulse at 5 Lines →
Triangle sensed at 8 Lines → selling at 3 Triangles → Square at 6 Triangles → Tempo at 2 Squares → Pentagon at 4 Squares →
Hexagon at 2 Pentagons + 30 Triangles → Tetrahedron at 2 Hexagons (and the **Sphere** is sensed as the far goal) →
Cube at 2 Tetrahedra + 20 Squares → Octahedron at 1 Cube → Icosahedron at 2 Octahedra →
Dodecahedron at 1 Icosahedron + 15 Pentagons → Circle at 1 Dodecahedron.
Rules live in `src/data/config/reveals.json`; discovery costs in `src/data/config/skills.json` (branch `forms`).

## 9. Pacing (from `npm run sim`)
A bot that plays efficiently and actively. A human is probably ~1.5–2× slower.

| Shape | Sensed | Discovered | First built |
|---|---|---|---|
| Line | 3s | — | 5s |
| Triangle | 31s | 1m08s | 1m18s |
| Square | 2m46s | 5m49s | 6m26s |
| Pentagon | 8m13s | 14m | 19m29s |
| Hexagon | 20m | 26m47s | 27m |
| Tetrahedron | 27m | 33m | 34m |
| Cube | 37m | 47m | 47m |
| Octahedron | 47m | 52m | 52m |
| Icosahedron | 58m | 1h09m | 1h10m |
| Dodecahedron | 1h10m | 1h29m | 1h30m |
| Circle | 1h30m | 1h34m | 1h35m |
| **Sphere (end)** | 34m | 1h53m | **~1h54m** |

- Each shape spends a few minutes (up to ~17) as an "Unknown form" before it's discovered.
- About 174 Lattice ranks proven by the Sphere; the research queue is busy ~43% of the time (timed research makes the bot
  spend less on the Lattice and more on building, so the Sphere comes slightly sooner than without timers).
- Energy is scarce: on average only ~15s of income is banked.
- Watch item: the early game (first 10–25 min) may feel slow for new players. See ROADMAP.
- Watch item: with Euclid's Postulates maxed, 3 Lines out-produce 1 Triangle, so a player has no Energy reason to build
  more Triangles until the Square is sensed. The reveal thresholds are what push it. The sim bot "explores" toward the next reveal.

## 10. Presentation
- **Layout:** top bar (resources, Lattice button, sound toggles, DEV) · left: inventory (counts, E/s, sell buttons) · center: stage · right: Constructor slots + build menu (compact rows grouped Generators / Plane / Solids / Limits).
- **Stage:** fixed SVG viewBox. Shapes orbit in loose, slightly elliptical bands (higher tiers further in). The center holds the spark point, slot progress arcs and an outline of the shape being built, which draws itself. The 3D solids and the Sphere are real rotating wireframes. Above the display cap, instances are recycled (fade out/in), so arrivals are always animated. Tapping a shape gives a ripple, a note and Energy.
- **Audio:** procedural Web Audio in a pentatonic scale, sine-only, ~150–900 Hz, soft attacks, echo, master lowpass. Generative ambience (sparse soft notes) has its own toggle (∿); ♪ mutes everything.
- **Toasts:** reveal messages and new Lattice nodes, max 4 on screen.

## 11. Tech
Vite + TypeScript, vanilla DOM + SVG, no framework. Fixed 20 Hz logic tick + rAF rendering.
localStorage save (key `vertex.save.v3`, autosave every 10s). See `AGENTS.md` for architecture.
