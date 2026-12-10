# VERTEX — Game Design Document (Draft v0.2)

> *Everything begins with a single point.*

## 1. Pitch
**Vertex** is a minimalist, menu-driven incremental management game about abstract geometry.
You click to create a single **Dot**. You then **build** more complex shapes from simpler ones
(Line → Triangle → Square → … → solids → beyond). You run a small, limited "construction" process and
decide what to build, what to keep and what to sell. The game uses SVG vector art, abstract animation
and generative sound.

### Pillars
1. **Menu-based building.** You buy and build from menus; you don't draw.
2. **Shapes are currency.** Recipes cost Energy **plus a fixed, geometrically logical number of shapes**.
3. **Limited capacity.** You can build **one thing at a time** at first. Getting more capacity is a core goal.
4. **Manual to automated.** Clicking comes first. Most of the work becomes automated over time.
5. **Active play only.** Progress happens only while the game is open and visible.
6. **Gradual reveal.** UI, features and shapes appear only when they become relevant. Nothing is shown all at once.
7. **One theme.** Abstract geometry and science throughout, with no chapters or theme changes.
8. **An end goal.** There is a final shape or state to reach (to be defined). No prestige.

---

## 2. Resources

| Resource | Role | Source |
|---|---|---|
| **Energy (E)** | Main currency | Produced every second by owned shapes |
| **Shapes** | Producers + building ingredients | Clicking (Dots), building, automation |
| **Insight (◇)** *(name TBD)* | Second currency for Theorems (upgrades) and capacity | **Selling/dissolving shapes**, clicking the stage, events, milestones |

### Selling shapes
- Any owned shape can be **dissolved** into Insight. Higher tiers give much more.
- This creates a three-way decision: **keep** (income), **build up** (progress) or **sell** (upgrades).
- *Prototype idea:* sell value = a fraction of the total Dots "contained" in the shape.

---

## 3. Building System (Core Mechanic)
- Each build has a **cost** (Energy + shapes) and a **build time**.
- The player has **1 Build Slot** at the start and can build only one thing at a time.
- Ingredients are **consumed when the build starts**. A progress animation plays on the stage.
- When the build completes, the shape appears and animates into the composition.
- Later unlocks:
  - **Queue**: line up the next builds (e.g. 3 queued)
  - **More slots**: parallel construction
  - **Faster builds**: Theorems reduce build time
  - **Assemblers**: automation that keeps a slot busy with a chosen recipe

> Being limited to one build at a time is what makes this a management game. Your time is the
> resource you allocate.

---

## 4. Recipes (Logical Shape Counts)
Shape counts are **fixed and based on geometry**. Only **Energy** costs scale with the number owned.

| Shape | Recipe | Logic |
|---|---|---|
| **Dot** | Click (free) | The origin |
| **Line** | 2 Dots + E | 2 endpoints |
| **Triangle** | 3 Lines + E | 3 edges (the edges share endpoints) |
| **Square** | 2 Triangles + E | 2 triangles tile a square |
| **Pentagon** | 3 Triangles + E | Triangulation: n-gon = n−2 triangles |
| **Hexagon** | 6 Triangles + E | 6 equilateral triangles |
| **Circle** | 6 Hexagons + E | Limit of polygons, "infinite sides" |
| **Tetrahedron** | 4 Triangles + E | 4 faces |
| **Cube** | 6 Squares + E | 6 faces |
| **Octahedron** | 8 Triangles + E | 8 faces |
| **Dodecahedron** | 12 Pentagons + E | 12 faces |
| **Icosahedron** | 20 Triangles + E | 20 faces |
| **Sphere** | Circles + E | — |
| *Later…* | Tesseract, fractals, spirals, tilings… | Toward the end goal |

**Energy cost:** `E = base × growth^owned` (growth ≈ 1.12–1.15). To be balanced in the prototype.

---

## 5. Production
- Every owned shape produces **Energy/s**. Higher tiers produce much more.
- *Experiment (undecided):* higher shapes also generate lower shapes. We'll try it in the prototype.

---

## 6. Gradual Reveal (Progression Flow)
The screen starts almost empty and fills in as you progress.

| Trigger | Reveal |
|---|---|
| Start | Empty dark stage + one pulsing dot "Spark" button |
| 1st Dot | Dot counter appears |
| 2 Dots | **Line** recipe appears in the menu; Energy counter appears |
| 1st Line | Energy production starts; Build Slot UI appears |
| ~3 Lines | **Triangle** recipe appears |
| 1st Triangle | **Sell** option + Insight currency appear |
| Some Insight | **Theorems** tab appears |
| Later | Automation tab, queue, extra slots, new shapes… |

Rule: a recipe is revealed when the player owns at least 1 of its ingredients, or reaches about 50% of its cost.

---

## 7. Automation (Revealed Later)
- **Pulse**: auto-generates Dots.
- **Queue**: line up builds.
- **Assemblers**: keep building a chosen recipe, with a **"keep at least N"** reserve.
- **Auto-sell** *(later)*: dissolve the surplus above a threshold.

---

## 8. Theorems (Upgrades, Paid in Insight)
| Theorem | Effect (example) |
|---|---|
| *Euclid's Postulate* | Lines produce ×2 |
| *Pythagorean Theorem* | Triangles produce ×2 |
| *Parallel Construction* | +1 Build Slot |
| *Golden Ratio φ* | All production ×1.618 |
| *Triangulation* | Build time −25% |
| *π* | Circles produce ×3.14 |
| *Euler's Formula* | Each shape type owned boosts all others by +2% |

---

## 9. Stage (Animated + Clickable)
- The menu is the controller, but the **stage always shows your shapes, animated**.
- A fixed SVG viewBox (not infinite) shows a living composition: dots drift and pulse, lines draw themselves, polygons rotate slowly and solids appear as rotating wireframes.
- **Builds are visible:** the ingredients fly together and fold into the new shape.
- **Clickable:** clicking a shape gives a visual ripple and a sound note. Later it can give small boosts or Insight.
- **Performance:** only a limited number of instances are rendered per type (e.g. max 30 dots drawn). Larger amounts are shown as density or glow.

## 10. Active-Play Rules
- The game **pauses when the tab is hidden** (`visibilitychange`). No offline gains.
- **Resonance events** *(later)*: occasional glowing shapes to click for a boost.

## 11. Art & Sound
- Dark background, thin glowing strokes, a minimal palette.
- Web Audio synthesized sounds, using a pentatonic scale so everything stays harmonic:
  - click = soft tick, build start = rising tone, build complete = chime, sell = descending tone
  - an ambient drone that gains layers as new shapes are revealed
- Mute/volume control.

## 12. Tech Plan
- **Stack:** Vite + TypeScript, vanilla DOM + SVG (no framework for now).
- **Structure:**
  ```
  vertex/src/
    core/    state, tick loop, economy, build slots, save/load
    data/    shapes, theorems, reveal rules (data-driven)
    render/  SVG stage + animations
    ui/      HUD, menus, tabs
    audio/   Web Audio synth
  ```
- Fixed logic tick (20/s) plus a rAF render loop. Autosave to localStorage.
- Later: PWA → desktop (Tauri) → mobile (Capacitor).

---

## 13. Prototype Scope (v0.1)
- [ ] Spark click → Dot
- [ ] Shapes: Dot, Line, Triangle, Square
- [ ] Energy production per second
- [ ] **1 build slot** with build time + progress
- [ ] **Sell shapes → Insight**
- [ ] 3–4 Theorems (incl. +1 build slot)
- [ ] Gradual reveal of UI elements
- [ ] Animated SVG stage showing owned shapes + build animation
- [ ] Click on stage shapes → ripple + note
- [ ] Basic Web Audio sounds
- [ ] Pause when hidden, autosave

## 14. Current Decisions (provisional, may change)
- Second currency: **Insight ◇** (from selling shapes, plus passive gain from Lattice nodes)
- **Dots produce no Energy.** They are pure material. Each spark gives Dots + Energy (1 + 2% of income)
- Higher shapes do **not** generate lower shapes (not tested yet)
- **End goal: the Sphere** = Circle + one of each Platonic solid (revealed after the first Tetrahedron)
- 13 shapes in 4 groups: Origin (Dot) · Plane (Line…Hexagon) · Solids (5 Platonic) · Limits (Circle, Sphere)
- Generators (Energy sinks): **Pulse** (auto Dots), **Tempo** (+10% build speed per level)

## 15. The Lattice (skill tree)
Replaces the old one-off Theorems. Data: `src/data/skills.ts`; logic: `src/core/skills.ts`; view: `src/ui/lattice.ts`.
- **Radial tree** grows out from the Origin with 6 branches: Origin, Construction, Plane, Solids, Limits, Insight
- **40 nodes**, most with **5 ranks** of small effects (+8% to +40%), and 6 **endless** nodes (∞) as long-term sinks
- **Costs mix Energy + Insight + Shapes** (shapes are consumed), and each rank costs more (`base × growth^rank`)
- **Fog of war:** bought + available nodes are shown; the next step shows as "?"; the rest is hidden
- Some nodes stay hidden until their shape is discovered (Solids, Limits, Insight branches)
- Stacking: bonuses of the same kind add up; different kinds multiply (shape × group × all × synergy)
- Effects: production (shape/group/all), synergy (per shape type owned), build speed, slots, spark, pulse,
  taps, sell value, passive Insight/s, build Energy cost reduction, Lattice cost reduction, unlock repeat
- Open with the **✳ Lattice** button or the **L** key. Drag to pan, scroll to zoom, click a node for details

## 16. Balance (simulated)
`npm run sim` runs a bot on the real game logic. Current bot results (a human is probably ~1.5–2× slower):
| Milestone | Bot time |
|---|---|
| Triangle | ~1m |
| Square | ~5m |
| Hexagon | ~25m |
| Cube | ~45m |
| Icosahedron | ~1h10m |
| Dodecahedron | ~1h28m |
| **Sphere (end)** | **~2h** |
- ~175 Lattice ranks bought by the Sphere; a new node every ~2–5 min
- Energy is scarce: average bank ≈ 14s of income (there is always something to spend on)
