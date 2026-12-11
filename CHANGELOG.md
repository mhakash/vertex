# CHANGELOG — Vertex

Newest first. Each entry records **what** changed and **why** (the owner's feedback),
so future work doesn't undo deliberate decisions.

## Unreleased — Lattice proofs draw in step with the timer
- **A Lattice node's outline draws edge by edge while it is proven**, so a solid, 4D or multi-piece form (Platonic
  solids, Penrose, Koch...) finishes exactly when the timer does. *Why: the owner saw the center's build fixed but the
  Lattice still drew every edge of a solid at once and looked done early (a dash restarts on every edge).* The
  edge-by-edge drawing (`pathSegments`, `segmentsUpTo`) now lives in `render/geometry.ts`, shared by stage and Lattice.

## Unreleased — Hints toward the next form
- **A "Something is near" row** in the build menu shows what to build to sense the next form, with lifetime progress
  (e.g. Tetrahedra 1/2 · Squares 12/20), once every shape the reveal rule names is known. It never names the form.
  *Why: the owner couldn't tell how to reach the Cube: its rule (2 Tetrahedra + 20 Squares) mixes shapes with no visible
  link, and nothing said what to do. The thresholds stay as they are; the player just gets to see them.*
- **A far goal's "Unknown form" row** (the Sphere, the Hypersphere) reads "Far away: keep discovering new forms" and no
  longer opens the Lattice. *Why: clicking it after the first Tetrahedron opened the Lattice on a node that can't show
  yet, so it looked like there was something to unlock and nothing was there.*

## Unreleased — Event log
- **A Log tab** (beside Build / Quests; a sheet tab on phones) keeps every announcement: reveals, discoveries, proofs,
  new / ready / solved quests, newest first, with the play time each happened. Lines added since the tab was last opened
  are marked. It appears with the first announcement and is saved (last 400 lines). *Why: toasts vanish after a few
  seconds, and the owner wanted a place to check what happened so nothing is missed.*
- All announcements now go through `game.log()` (`core/log.ts`), which the UI toasts, so the two can't drift apart.
  "Quest ready" is logged once per save, so it no longer re-toasts on every reload.

## Unreleased — Repeat for quick builds
- **An idle slot's chip opens its menu too** (once Automaton is proven), titled "Last: Line", so ⟲ Repeat can be switched
  on after the build has ended. *Why: a Line (3 s) finished before the owner could tap its chip, so repeat was out of reach
  for quick builds.*

## Unreleased — Lighter quest cards, a claim celebration
- **Cards are compact**: icon + name, one line per goal (icon, short label like "Deliver Lines", count, thin bar),
  reward chips (◇, E, shapes, ✦ boons). Flavor text moved to the tooltip; the Easy/Hard/Grind tags are gone (the tier stays
  in the data for balancing). *Why: the owner found the cards too text-heavy.*
- **Claiming celebrates**: the card shines and draws a check seal, sparks burst from the button, rewards fly in an arc to the
  Energy / Insight counters or the shape's Forms row (which bump), boons float up, golden waves ring out on the stage, a
  bell-like arpeggio plays (≤ 750 Hz), then the card folds away. One-shot Web Animations, no filters.
- **Book of Problems moved** to ring 2 at −26° (new optional node field `angle`): at ring 1 its label overlapped Dissolution.

## Unreleased — Quests
- **A Quests board**, sensed at 6 Lines and opened by a new ring-1 Lattice node, **Book of Problems** (Insight branch,
  30 E + 3 Lines). Until then the Quests tab shows a sealed hint that opens the Lattice at the node. Up to 5 quests are open
  at once; new ones arrive one by one as the player grows, with a toast and a sound. *Why: the owner wanted tasks that
  force players to use every feature, with progressive disclosure and a sense of discovery.*
- **53 quests** (`config/quests.json`) from the first minute to the Hypersphere, tagged Easy / Hard / Grind: deliver shape
  combinations and donate Energy or Insight (all lost on claim), build or hold N, discover a form, prove a node, reach an
  Energy rate, spark/tap/dissolve N, raise Pulse/Tempo, run slots on repeat. A quest only appears once every shape it
  names is known and the features it uses are revealed, so it never spoils anything.
- **Rewards**: Energy, Insight, shapes, and small permanent boons (Lattice effect kinds, applied in `mods()`).
  *Why small: bigger boons made the bot reach the Hypersphere 18–21% sooner; now it's ~10% sooner (7h04 → ~6h27), most of
  it early, where quests steer builds toward what pays.*
- Phones: Build / Forms / **Quests** sheet tabs. Dev panel: open / solve / clear quests. The sim bot plays quests and
  prints when each appeared and was solved; the smoke test claims one.

## Unreleased — Pinned constructor
- **The constructor stays put**: only the recipe list under it scrolls (desktop menu and the phone sheet; on phones the
  Forms list scrolls on its own too). Slots are small chips: shape icon, time left and a thin bar (plus the name where
  there's room); on a phone all 6 fit one 38px row, stacking icon over time. Tap a chip for ⟲ Repeat / ✕ Cancel.
  *Why: the owner wanted running builds always in reach, and the slot cards took too much space on mobile.*

## Unreleased — Aligned Forms list with pop-up cards
- **Forms rows share one set of columns** (CSS subgrid), so counts and ◇ sell buttons line up; names stay on one line where
  there's room. Sell buttons use `fmtShort` (37.5K, not 37.50K). Desktop Forms panel 240 → 270px.
  *Why: the owner found the zig-zagging numbers odd, and the rate text under each name not important.*
- **Tap a row for its pop-up card** (Lattice look), floating beside the Forms panel on wide screens and above the row on
  phones: description, Energy/s each and in total, Insight value, Dissolve 1 / ×10 / All (touch has no Shift/Alt). Closes
  on an outside tap, Escape, ✕ or the Lattice opening. The E/s line under each name is gone.
- Solid, 4D and multi-piece outlines draw edge by edge in step with the build timer (a dash restarts on every edge, so they
  looked finished early).

## Unreleased — The center point splits per constructor
- **With 2+ builds running, the center point splits** into one smaller point per constructor, each with its own progress
  ring and drawing outline; they glide apart and merge back into one as builds finish. Consumed shapes fly into the point
  that is building, and completion rings start there. *Why: the owner found the stacked rings (and one outline for slot 0
  only) odd with 2 constructors.*

## Unreleased — Phone fixes: top bar, Android tap box and sound
- **Phone top bar in two rows**: VERTEX + sound/power buttons on top, Energy/Insight (labels aligned) + Lattice below.
  *Why: flex-wrap left the buttons alone on a third line, which looked odd.*
- **No tap highlight**: Android Chrome drew a box over the stage SVG when the center point was touched.
- **Sound on Android**: audio also unlocks on pointerup/touchend/click/keydown; Chrome on Android doesn't treat a touch
  pointerdown as a user gesture, so the AudioContext never started there.

## Unreleased — Blended layout on desktop
- **The stage-under-panels layout now applies to desktop too** (every width ≥901px; panels 240/330px, slimmer 220/300px at
  ≤1280px). *Why: the owner wanted the tablet blending on desktop as well.*

## Unreleased — Beyond the Sphere: 9 new shapes, steep Lattice ranks (save key v5)
- **9 new shapes after the Sphere**, from the original plan ("Tesseract, fractals, spirals, tilings…"): **Patterns** (Golden
  Spiral, Penrose Tiling), **Fractals** (Koch Snowflake, Sierpiński Tetrahedron, Mandelbrot Set) and **Hyperspace** (Tesseract,
  24-cell, 600-cell, and the **Hypersphere**, the new end goal). Recipes follow geometry (Tesseract = 8 Cubes, 24-cell = 24
  Octahedra, Koch = 1 + 3 + 12 Triangles…); the 600-cell is 5 interlocked 24-cells + 20 Icosahedra, because 600 Tetrahedra can
  never be held at once with costs growing per owned shape. Each is discovered in the Forms branch (Gnomon … Glome).
  *Why: the owner wanted every shape of the endgame plan in the game, with the Sphere as a milestone and a new final shape.*
- Real 4D wireframes on the stage (rotated in 4D, projected to 3D, then to the screen); the Hypersphere is linked Hopf circles.
- **10 new Lattice nodes** for the new groups: Golden Angle, Self-Similarity, Hausdorff Dimension, Chaos Game ∞ (Limits);
  Schläfli Symbol, Hopf Fibration, Hyperspace ∞ (Solids); Assembly Line (+1 slot, 6 max); Gödel's Incompleteness (Insight).
  Lattice bonuses can now target any group (`prod` target `pattern`/`fractal`/`hyper`).
- **Lattice ranks are much steeper**: per-rank growth on every multi-rank node went from ×2.2–2.6 to ×3.9–4.6 Energy,
  ×1.7–1.8 to ×2.3–2.4 Insight and ×1.5–1.6 to ×1.9–2 shapes (endless nodes +0.5 / +0.2 / +0.2). Research: `4s + 7s × (ring − 1)`,
  ×1.45 per rank, max 30 min (was 3s + 4s, ×1.15, 2 min). Nodes now take 10 min to hours to max instead of minutes.
  *Why: the owner found ranks and upgrades far too easy and wanted the game to last many hours, not 2–3.*
- Mid-game shapes (Pentagon → Sphere) cost ~1.7× more and scale a bit faster per owned.
- Pacing (sim bot): Sphere ~1h54m → ~2h15m; **Hypersphere ~7h** (a human ~10–14h). Sim: runs to the Hypersphere, reports when
  each node was maxed, and invests in shapes that pay back within ~10 min (was 5).
- Save key `vertex.save.v5` (new shapes in the state).

## Unreleased — Tablet & phone layout, floating dev panel
- **Small screens (≤900px, e.g. iPad portrait, phones): the stage stays pinned on top and only the menus below it scroll** (`#panels`). Before, the whole page scrolled and the stage went out of view. *Why: the owner tests on an iPad.*
- **Stage and menus blend on tablets.** Landscape 901–1280px (iPad mini/Air/Pro 11): the stage fills the whole area and the inventory/menu float over its edges with a fade (solid at the screen edge → clear at the stage); the SVG is offset so the point sits in the middle of the open area. Shapes are ~50% larger on an iPad mini. Portrait ≤900px: the stage is taller than its row and runs on under the menu sheet's faded top; rows fade out as they scroll up into it. No backdrop-filter (CPU blur on iPad). *Why: the owner found the play area too small on smaller iPads and wanted the menus to be part of it.*
- **Compact Forms rows at ≤1280px**: smaller icon (17px), name 12px, count 14px, sell button and padding; a row is ~28px instead of ~42px, so all 13 forms fit on an iPad mini in landscape. *Why: the owner found the inventory numbers and text too big on iPad.*
- **Build / Forms tabs on small screens (≤900px)**: once both exist, the menu sheet shows one at a time (`#sheet-tabs`, pinned at the sheet's top; `#panels.tabbed` / `.show-forms`). The page also no longer grows wider than a phone screen (the top-bar resources wrap). *Why: the owner wanted the forms in their own tab in mobile view.*
- **Lattice button has a fixed place** beside the top-right buttons (a direct child of `#topbar`), not after the resources, so the changing Energy/Insight widths no longer push it around. *Why: the owner found its moving position distracting.*
- `100dvh` instead of `100vh` so iOS Safari's toolbars don't cut off the bottom.
- **Lattice button icon is drawn (SVG)**, not the ✳ character, which iOS renders as a colour emoji. Node glyphs and inline symbols get U+FE0E (`glyph()` in `ui/dom.ts`) for the same reason (e.g. ⚡). The research countdown on the button has a fixed width, so the button no longer resizes as the time changes length. *Why: the owner saw an emoji icon and a jittering button on iPad.*
- **Lattice ring guides are solid, not dashed** (a dashed ring is ~500 dashes Safari strokes on the CPU on every repaint they cross). Dev panel: "Lattice parts" switches to hide parts of the tree on a device, and a "worst frame gap" readout (one stall, not the 1 s fps average). *Why: on the owner's 6th-gen iPad, dragging or closing the card stalled up to ~800 ms with JS at ~4 ms, i.e. Safari painting.*
- **Lattice pans on the GPU**: the tree is one layer (`.lattice-world`) moved by a CSS transform, instead of an SVG `transform` that repainted the whole tree on every drag frame. It's redrawn once after a zoom settles, so it stays sharp. The Lattice has no SVG filters any more (maxed, proving and burst glows are stroke width now; origin halo is a soft disc). The zoom is baked into the SVG's size once it settles, so the layer is only as big as what's shown (~25 MB instead of ~70 MB on a 2 GB iPad). Panels under the Lattice stop updating while it's open. `npm run perf` has a "lattice drag" scenario (headless drag CPU ~37% → ~23%). *Why: on the owner's iPad, dragging the Lattice, or closing the card, fell to ~7 fps.*
- **Lattice card closes without a stall on iPad**: it's hidden with `visibility` (class `closed`) instead of `display: none`, so it keeps its GPU layer and closing needs no layout or repaint of the tree behind it. The Lattice also caches its size (updated on open/resize) and the card's size (ResizeObserver) instead of reading layout every frame. `npm run perf` gained "lattice + card" and "card closed" scenarios. *Why: on the owner's iPad, closing the card froze for a moment (fps counter fell from 30 to 13–15).*
- **Dev panel is a floating window**: drag by its header, resize from the bottom-right grip (works with touch), minimize (–), and the content scrolls. Position and size are remembered (`vertex.dev.rect`) and kept on screen after rotation.

## Unreleased — Power & heat
- **The stage glow is one blur pass** (`#glow-stage`, fixed to the viewBox) instead of one filter per shape layer (~15 full-stage blurs every frame). Looks the same.
- **Frame rate capped at 60 fps** (120 Hz ProMotion screens drew twice as often for nothing); the stage isn't drawn while the Lattice covers it.
- Affordable Lattice nodes pulse their stroke instead of an animated `drop-shadow`.
- **Power saver** (⚡ in the top bar, saved in settings): 30 fps, no glow, endless CSS animations stop.
- `npm run perf` measures CPU per scenario; dev panel shows fps and JS ms per frame (`window.vertexPerf`).
- Measured (`npm run perf`, headless, 60 fps): late-game stage ~111% → ~88% CPU, Lattice open ~118% → ~56%; power saver ~40% / ~12%. On a 120 Hz MacBook the old build also drew 2× the frames, so the real saving is larger. *Why: the owner's MacBook ran hot and macOS flagged Chrome for significant energy use.*

## Unreleased — Timed research
- **Proving a Lattice rank takes time**, one at a time (costs up front, cancel refunds). Durations come from `economy.json` `research` (ring-based, growing per rank) or a node's `time` (discovery nodes: 6s → 120s). *Why: the owner felt upgrades had no interesting animation and wanted them constructed like shapes.*
- Animation: filling ring, turning scaffold, the icon's outline drawing itself (a discovery's "?" fades as its shape appears), energy flowing along edges, countdown, ripple on completion. The ✳ Lattice button shows a countdown and bar; the card shows "Proving… Ns left" with a progress bar.
- Sim: Sphere ~1h54m (was 2h06m), 174 ranks; reports how busy research is (~43%). Shape costs now say "1 Tetrahedron" not "1 Tetrahedra".

## Unreleased — Lattice camera & anchored card
- WASD / arrow keys pan smoothly (plus drag, as before); wheel/+/− zoom toward the cursor; Space recenters. *Why: the owner wanted the Lattice to feel game-like on PC. Screen-edge panning and disabling mouse drag were tried and reverted at the owner's request.*
- The detail card is anchored next to the selected node and follows it (above/below on phones), instead of sitting top right.
- Esc closes the card first, then the Lattice.

## Unreleased — Discovery
- **Shapes must be discovered in the Lattice.** Once sensed, a shape appears as a dashed "Unknown form" row; a new **Forms** branch (11 nodes, one per shape after the Line) reveals each one when proven. Nodes that would spoil an undiscovered shape stay hidden. *Why: the owner felt reveals came too fast and wanted real discovery and progression.*
- **Slower reveals:** Line at 10 Dots (was 2); the Lattice at 3 Lines; each shape is sensed only after several builds of the previous tier (e.g. Triangle at 8 Lines, Square at 6 Triangles).
- The Lattice has 7 branches (re-angled; ring spacing 130 → 145).
- The sim reports sensed → discovered → built times per shape, and the bot explores toward the next reveal. Sphere: ~2h06m (was ~2h).
- New save key `vertex.save.v4` (old saves are discarded).

## Unreleased — Balance config in JSON
- **All game parameters moved to JSON** in `src/data/config/` (`economy.json`, `shapes.json`, `skills.json`, `reveals.json`), with a field reference in its `README.md`. *Why: the owner wants balancing to be easy, without touching code.*
- Constants that were hard-coded in the logic are now config too: starting resources, base slots, spark Dots/Energy and income share, Dot tap Energy, cost-discount floors, Lattice ring/lane spacing.
- Reveal conditions are declarative (`built`/`owned`/`energy`/`insight` thresholds).
- Every file is validated on load; a typo throws `[config] file path: problem` instead of silently producing NaN.
- No numbers changed: the sim output is identical to before.

## v0.3 — The Lattice
- **Replaced the 17 one-off Theorems with the Lattice**, a 42-node radial skill tree in its own full-screen view (pan/zoom, detail panel, fog of war). *Why: the owner said the upgrades were "massive" and wanted gradual upgrades in a big tree whose costs include shapes, Energy and Insight.*
- Most nodes have 5 ranks of small effects; 6 endless nodes act as long-term sinks; costs mix Energy + Insight + Shapes.
- New effect kinds: synergies (per shape type owned), passive Insight/s, build-cost and Lattice-cost reductions.
- The sell value now scales with Lattice bonuses (the inventory button shows the live value).
- The sim bot now plays the Lattice (it builds shapes for nodes and sells surplus for Insight).
- Toasts are capped at 4; only a node's first rank shows a toast.
- New save key `vertex.save.v3`; old saves are discarded (pre-release, no migrations).
- Added `npm run smoke` (browser smoke test) and the agent docs (`AGENTS.md`, `ROADMAP.md`, this file).

## v0.2.2 — Soothing audio
- All sounds are sine waves in a warm register, with soft attacks, a master lowpass and a longer, darker echo; automated build starts are silent; sounds are throttled; the ambience's range and density are capped. *Why: the owner said the music had become harsh after the 13-shape update. The pitch remapping had pushed common sounds to 1–2.6 kHz, and the ambience range grew to ~20 kHz.*

## v0.2.1 — 13 shapes & scarcity rebalance
- Added Pentagon, Hexagon, the 5 Platonic solids (3D wireframes), Circle and **Sphere** (the end goal). *Why: the owner asked for 8–10 more shapes and for the player to feel scarcity.*
- **Dots no longer produce Energy**; sparks give Energy instead. *Why: piles of Dots created unlimited Energy.*
- Added the Tempo generator (an Energy sink), slot-adding upgrades and longer build times; Golden Ratio ×3 → ×1.618 (Dodecahedra were overpowered).
- Added the balance simulator (`npm run sim`).
- Build menu grouped into Generators / Plane / Solids / Limits.

## v0.1.x — Prototype polish
- **Compact menu rows** replaced large cards; the whole row is the button. *Why: cards took too much space for many shapes.*
- **Organic orbits:** loose bands with per-instance radius, speed and wobble, gap-aware placement. *Why: identical shapes formed a perfect ring that looked "weird".*
- **Recycling above the display cap:** new shapes still emerge from the center while old ones fade; a shimmer swaps instances. *Why: with many shapes the arrival animation used to stop; the owner wanted the "illusion of all being there".*
- **Smooth progress:** per-frame bars + interpolation between ticks. *Why: progress bars were stuttery.*
- **Ambient drone → generative notes.** *Why: the low hum sounded like PC fan noise.*
- Fixed "1000.0B" number formatting.

## v0.1 — Prototype
- Spark → Dots; Line/Triangle/Square; Energy; one build slot with build time; selling → Insight; 8 Theorems; Pulse; gradual reveal; animated SVG stage; Web Audio; pause when hidden; autosave; dev mode.
