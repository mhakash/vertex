# AGENTS.md — Guide for coding agents working on Vertex

Read this first. It describes how the project is built, how to verify changes,
and the conventions and pitfalls learned so far. Keep it up to date when you
change architecture or conventions.

Related docs:
- `GAME_DESIGN.md`: what the game is (design, systems, numbers)
- `ROADMAP.md`: what to build next, open questions, ideas
- `CHANGELOG.md`: what has been built, and why
- `README.md`: quickstart for humans

---

## 1. Project in one paragraph

**Vertex** is a browser-based, menu-driven incremental management game about
abstract geometry. The player clicks a point to make **Dots** and builds ever more
complex shapes (Line → Triangle → … → Platonic solids → Circle → **Sphere** → patterns,
fractals and 4D polytopes → **Hypersphere**, the end goal) in a limited number of **build slots**. Shapes produce **Energy**; selling
shapes yields **Insight ◇**. A radial skill tree, **the Lattice**, provides gradual
upgrades paid in Energy + Insight + Shapes. Everything is SVG vector art with
procedural Web Audio sound. Progress happens **only while the tab is visible**
(no offline gains). **No prestige.**

## 2. Working agreements with the product owner

These are decisions the owner has made. Don't reverse them without asking.
- Tech: **TypeScript + Vite, vanilla DOM + SVG**, no UI framework. Browser first; other platforms later (PWA → Tauri → Capacitor).
- Visuals: **SVG vector graphics**, abstract geometry, dark background, thin glowing strokes. One theme throughout (no chapters/re-skins).
- **Menu-based**: players buy/build from menus and never draw. The stage shows animated shapes and is clickable (taps give small bonuses).
- **Recipes use logical shape counts** (based on real geometry). Only Energy costs scale with the number owned.
- **Scarcity matters**: the player should always feel short of something. Upgrades are **gradual** (many small ranks), not big multipliers.
- **Active play only**: the game pauses when the tab is hidden.
- **No prestige.** There is an end goal: the **Hypersphere** (the Sphere is the big milestone before it, chosen by the owner). Content may extend beyond it.
- **Lattice ranks must be expensive** (steep per-rank growth, long research). The owner found ranks far too easy; don't flatten the curves back.
- **Features are revealed gradually**: never show everything at once.
- **Sound must be soothing.** Warm register (~200–900 Hz), sine waves, soft attacks, no constant drones. The owner noticed harshness twice; see §8.
- **Pre-release: no save migrations.** If the save format changes incompatibly, bump the key in `src/core/save.ts` and add the old one to `OLD_KEYS`.
- **Power saver is manual only** (⚡ button). Don't switch it on automatically (e.g. on battery); the owner chose this.
- A **dev mode** must always exist for testing (time skip, resources, unlocks).

## 3. Commands

```bash
npm install
npm run dev        # Vite dev server (http://localhost:5173). Dev mode is on automatically.
npm run typecheck  # tsc --noEmit (strict, noUnusedLocals/Parameters)
npm run build      # typecheck + production build → dist/
npm run sim        # balance simulator (bot plays to the Hypersphere, ~1 min) → timeline, Lattice first rank → maxed, scarcity
npm run sim -- --hours 6 --verbose
npm run smoke      # browser smoke test (headless Chrome) → pass/fail + screenshots in .smoke/
npm run perf       # CPU per scenario (early / late stage / Lattice); add --power-saver, --secs N, --headed
```

**Before committing, always run `npm run typecheck`, `npm run smoke`, and `npm run sim`** (the sim
only matters if you touched balance or economy). Look at the `.smoke/*.png` screenshots
after visual changes.

Notes:
- `smoke` needs Google Chrome installed (uses `playwright-core` with `channel: 'chrome'`).
  It starts its own Vite server on a free port and uses a fresh browser profile.
- Vite 8 refuses a second dev server for the same project ("command lock"). If the owner
  is running `npm run dev`, test against `http://localhost:5173` instead of starting another one.
- TypeScript is v7 (native). `tsx` runs the scripts.

## 4. Architecture

```
index.html           static shell: #topbar, #stage-wrap, #panels (#inventory + #menu), #toasts, #dev-panel
src/
  main.ts            wiring: Game + Stage + UI + Synth + DevTools, main loop (fps cap), autosave, visibility pause
  perf.ts            runtime counters (fps, JS ms/frame) → dev panel, window.vertexPerf
  style.css          all styles (CSS variables at :root)
  data/
    config/          ★ ALL balance numbers, as JSON (edit these to tune the game; README.md = field reference)
      economy.json   start resources, base slots, spark, tap, Pulse, Tempo, cost floors
      shapes.json    13 shapes: recipe, costs, build time, production, sell value, color, orbit, size
      skills.json    the Lattice: layout, branches + 42 nodes (effects, costs, ring/lane)
      reveals.json   gradual-reveal rules (key → declarative condition → toast message)
    check.ts         validation helpers: bad JSON throws "[config] file path: problem" at load
    shapes.ts        loads + validates shapes.json → SHAPES, SHAPE_IDS, BUILDABLE, SOLIDS, ShapeId type
    rules.ts         loads + validates economy.json → RULES
    skills.ts        loads + validates skills.json → SKILLS, SKILL_MAP, BRANCHES, Effect types
    reveals.ts       loads reveals.json → REVEALS (conditions compiled to functions)
  core/              game logic, no DOM (runs in Node for the simulator)
    state.ts         GameState type + createInitialState()
    game.ts          Game class: actions (spark, startBuild, sell, buySkill, buyPulse, buyTempo…), update(dt), simulate()
    economy.ts       pure formulas: costs, production, build time, slots, spark/tap/pulse/sell, insight rate
    skills.ts        Lattice logic: aggregated modifiers (cached), costs, visibility (fog of war), effect descriptions
    events.ts        typed event emitter (GameEvents)
    save.ts          localStorage save/load/export/import
    format.ts        number/time formatting (fmt, fmtInt, fmtTime)
  render/
    geometry.ts      SVG helpers, polygon vertices, 3D wireframe models + projection, drawShape(), iconSvg()
    stage.ts         animated stage: per-shape instance pools, orbits, recycling, effects, build progress at center
  ui/
    dom.ts           h() element helper, reveal(), setText()
    ui.ts            top bar, inventory, constructor slots, build menu rows, toasts
    lattice.ts       skill tree overlay view (SVG, pan/zoom, detail panel)
  audio/
    synth.ts         procedural Web Audio: pentatonic voices, echo, master lowpass, generative ambience
  dev/
    devtools.ts      dev panel (` key) + window.vertex console handle
scripts/
  sim.ts             balance simulator bot
  smoke.ts           browser smoke test
```

### Data flow
- **`GameState` is the single source of truth** (plain JSON, saved as-is). Render and UI read it every frame or tick and never keep their own copy of game data.
- **All mutations go through `Game` methods.** Stage/UI call `game.spark()`, `game.startBuild(id)`, `game.buySkill(id)`, etc.
- `Game` emits **events** (`buildStart`, `buildComplete`, `sell`, `skill`, `reveal`, `fail`, …). Sound, toasts and stage effects subscribe to them. `game.events.muted = true` during `simulate()` (time skip), so skips are silent.
- `core/` and `data/` must stay **DOM-free**, because the simulator imports them in Node.

### Main loop (`main.ts`)
- `requestAnimationFrame` loop. Logic runs in **fixed steps of `TICK = 0.05s`** using an accumulator (×`dev.speed`). Real dt is capped at 0.25s, so there's no catch-up after a hidden tab.
- `game.lag` = leftover accumulator time. Use `game.jobProgress(job)` for **smooth visual progress** between ticks (bars would stutter otherwise).
- Rendering is capped at 60 fps (30 in power saver, `settings.powerSaver`). The stage is skipped while the Lattice is open. UI `update()` runs at ~10 Hz. UI `frame()` (progress bars only) runs every frame.
- Autosave every 10s, plus on `pagehide` and when the tab is hidden.

### Economy rules (see `core/economy.ts`)
- Shape energy cost = `baseEnergy × energyGrowth^owned × costMultiplier` (owned = current count, so consuming shapes lowers costs).
- Production multiplier = `(1+shape%) × (1+all%) × (1+group%) × synergies`. Bonuses of the same kind add up; different kinds multiply.
- Build time = `buildTime / (tempoSpeed × (1 + lattice buildSpeed))`.
- Slots = `1 + lattice slots` (max 5 currently).
- **Dots produce no Energy** (intentional, see CHANGELOG). Each spark gives Dots + Energy (`1 + income × (2% + lattice)`).

### Discovery (sensed → known)
- A shape is **sensed** when its reveal key is set (`config/reveals.json`) and **known** once its discovery node
  (`{"kind": "discover", "shape": …}`, branch `forms`) is proven. `sk.isKnown(s, id)` decides; shapes without a
  discovery node (Dot, Line) are known as soon as they're sensed. `DISCOVERED_BY` in `data/skills.ts` maps shape → node.
- Unknown shapes can't be built (`canAfford`/`startBuild`), show as a "?" **Unknown form** row (click → `lattice.focus(node)`),
  and are hidden from the inventory. Lattice nodes that mention an unknown shape (icon, shape costs, `prod` target) are hidden.
- Dev "Reveal all" also proves every discovery node.

### The Lattice (`data/skills.ts`, `core/skills.ts`, `ui/lattice.ts`)
- Node = `{ id, branch, ring, lane, requires[], maxRank (0 = endless), effects[], cost: {energy,insight,shapes: [base, growth]}, icon, revealKey? }`.
- Position: polar, `radius = ring × 130`, `angle = branchAngle + lane × 100 / radius`. Check new nodes visually for overlap (`npm run smoke` → `05-lattice-full.png`).
- **Effects are declarative.** To add a new effect kind: extend the `Effect` union and `EFFECT_KINDS`/`parseEffect()` in `data/skills.ts` → `apply()` in `core/skills.ts` → `describeEffect()` → consume it in `economy.ts`.
- `mods(s)` is cached per state object and keyed on `s.skillRev`. **Any code that changes `s.skills` must do `s.skillRev++`** (dev tools do this).
- View (`ui/lattice.ts`): the camera eases `view` toward `target` in its own rAF loop while open (`frame()`); WASD/arrow keys move `target` (tuned by `CAM`); dragging (any pointer) sets both. The camera is a CSS transform on `.lattice-world` (the whole SVG at world size, its own GPU layer), not an SVG `transform`, so panning never repaints the tree; Zoom is baked into the SVG's size (`setRaster`) once it settles (`sharpen()`); the CSS scale only covers the difference while easing, so the layer is never bigger than what's shown. While the Lattice is open, `ui.update()`/`ui.frame()` skip the panels under it. Input listens on `.lattice-pan`. The owner rejected edge-panning and mouse-without-drag, so don't bring them back. The detail card is placed beside the selected node every frame (`placeCard()`); don't give it CSS `transform` animations, the inline transform positions it.
- **Timed research**: `buySkill()` pays and starts `state.research` (one at a time); `update()` advances it and `finishResearch()` adds the rank, bumps `skillRev` and emits `skill`. So `skill` means *completed*; `researchStart`/`researchCancel` mark the rest. `canBuySkill` is false while anything is being proven. Durations: `sk.researchTime()` (economy.json `research`, node `time`). Dev "Finish builds" and instant builds also apply to research. The Lattice animates it in `animateResearch()`; the top-bar button in `UI.frame()`.
- Visibility: `open` (prerequisites met), `unknown` (shown as "?", one step away), `hidden`. `revealKey` hides a node until a reveal key is set.

### Stage (`render/stage.ts`)
- One pool of SVG instances per shape, capped at `displayCap`. When the count is above the cap, instances are **recycled**: a new arrival still emerges from the center while an old one fades out. Consumed shapes fly into the center and replacements fade in. A slow "shimmer" keeps swapping instances. Don't remove this; the owner asked for it explicitly.
- Instances move in **orbit bands** (`orbit: [inner, outer]`), each with its own radius, speed and wobble, and new ones are placed in the largest angular gap. Don't go back to single rings; the owner found them "weird".
- 3D solids: `MODELS` in `geometry.ts` (vertices + edges by minimum distance), projected every frame with `update3D()`. Back edges are drawn dimmer.
  Models with **4D vertices** (Tesseract, 24-cell, 600-cell, Hypersphere) are turned in 4D (angles tied to the 3D ones) and
  perspective-projected to 3D first. Models with >300 edges (the 600-cell) draw hairlines. The 600-cell is the heaviest shape
  (~0.17 ms/frame each on a laptop); keep its `displayCap` low.
- Flat non-polygons (Golden Spiral, Penrose, Koch, Mandelbrot) are SVG paths from `PATHS_2D` in `geometry.ts`.
- Adding a shape: id in `ShapeId`/`KNOWN_IDS` (`data/shapes.ts`), entry in `shapes.json` (next to its group), art in
  `geometry.ts` (`MODELS` or `PATHS_2D`), a reveal rule, a `forms` discovery node, and the smoke test's late-stage counts.

## 5. How to… (recipes)

**Add a shape**
1. `src/data/shapes.ts`: add the id to `ShapeId` and `KNOWN_IDS`. Then add an entry to `config/shapes.json` (order = tier). Pick a logical recipe.
2. `src/render/geometry.ts`: 2D polygons go in `POLYGON_SIDES`; 3D shapes get a `MODELS` entry. Special shapes get a branch in `drawShape()`.
3. `src/render/stage.ts` → `place()`: add a rotation style if the default isn't right.
4. Add a reveal rule (when it's sensed) to `config/reveals.json` and a discovery node to the `forms` branch of `config/skills.json`.
5. Consider Lattice nodes that use it. Then run `npm run sim` and `npm run smoke`.

**Add a Lattice node**: add it to `nodes` in `config/skills.json` with a sensible `ring`/`lane`, check the layout in the smoke screenshot, then run the sim.

**Add a reveal**: add a rule to `config/reveals.json`, then gate the UI with `reveal(el, !!state.revealed[key])`.

**Add a sound**: add a method to `Synth` that uses `voice()` with sine, soft attack and a warm register. Rate-limit it with `throttle()`. Subscribe in `main.ts`.

**Change balance**: edit `src/data/config/*.json` → `npm run sim` → compare against the targets in `GAME_DESIGN.md` §9 → update that table.

## 6. Dev mode

- Automatic under `npm run dev`. In production builds use the `?dev` URL param (saved in localStorage; `?dev=0` turns it off).
- Panel (` key or DEV button) is a floating window: drag the header, resize with the corner grip (pointer events, so touch works), – minimizes. Rect saved in `vertex.dev.rect`.
- Panel contents: pause/speed 1–50×, skip +10s…+1h, instant builds, finish builds, add Energy/Insight/shapes, reveal all, Max/Clear Lattice, Pulse +1, save/export/import/log/RESET.
- Console: `vertex.state`, `vertex.game`, `vertex.eco`, `vertex.skip(seconds)`.

## 7. Conventions

- TypeScript strict. No unused locals/params (the build fails otherwise).
- Keep **every balance number in `src/data/config/*.json`**, never as a literal in the logic. A new tunable goes into the JSON, its loader (with validation) and `config/README.md`.
- Data-driven over special cases: prefer adding effect kinds or data fields to `if (id === 'x')` branches.
- UI updates touch the DOM only when values change (`setText`, `classList.toggle`).
- Write comments that explain *why*, especially for balance and UX choices.
- Commit messages: imperative summary of the feature/fix.

## 8. Pitfalls learned (don't repeat these)

- **Audio harshness**: low constant sine drones (55–165 Hz) sound like PC fan noise. Pitches above ~1.2 kHz, triangle/square waves and fast attacks feel harsh. Ambient ranges must be **capped**: one version grew with shapes discovered and reached ~20 kHz.
- **Repeated-build sounds** pile up with many slots. Automated build starts are silent (`auto` flag) and sounds are throttled.
- **Toasts** must be capped (max 4 on screen). Bulk actions (dev tools, reveal all) can spam them.
- **Progress bars** need per-frame updates plus interpolation (`jobProgress`), or they stutter at the 20 Hz tick.
- **Number format**: rounding can produce "1000.0B". `fmt()` rolls over to the next suffix.
- **Sim bot exploring**: reveals now need several builds of the previous tier. A bot with no sensed goal must build toward the next reveal (`explore()` in `sim.ts`), or it stalls: with Euclid maxed, Triangles lose Energy compared with their 3 Lines.
- **Sim bot behaviour**: the bot reserves only the goal's *direct* ingredients. Reserving the whole recursive tree made it never invest or sell, which distorted balance conclusions. If sim results look odd, check bot logic before changing the numbers.
- **Dots producing Energy** made Energy unlimited (Dots pile up endlessly). That's why they produce 0.
- **Heat/battery**: SVG filters are re-rendered whenever anything inside them moves. Never put a filter on each layer or instance of the stage; everything glowing goes inside the one `glow-stage` group. Don't animate CSS `filter`/`drop-shadow` in endless loops (many Lattice nodes at once). Run `npm run perf` before and after visual changes.
- **Layout**: `#panels` is `display: contents` on wide screens (three grid columns) and the single scroll area under a pinned stage at ≤900px. On every screen size the stage spans the whole layout *under* the panels (≥901px: desktop and tablet landscape, slimmer panels at ≤1280px; ≤900px: the menu sheet), which fade into it (`--inv-w`/`--menu-w` offset the SVG so its center is in the open area). At ≤900px Build and Forms are two tabs of that sheet (`#sheet-tabs`, shown once both are revealed). No `backdrop-filter` there: it would blur the animated stage on the CPU every frame. Don't make `#layout` or the page scroll on small screens; the owner wants the stage always visible. Test on iPad with `npm run dev -- --host`. The owner's iPad is a **6th generation (2018, A10, 2 GB RAM)**: treat it as the low-end target for paint cost and layer memory.
- **iPad Safari stalls**: no SVG filters (`drop-shadow`, `url(#…)`) in the Lattice tree; Safari runs them on the CPU whenever the area around them repaints. Use stroke width/opacity for glow. No `stroke-dasharray` on long paths (the ring guides): Safari strokes every dash on each repaint they cross; that alone caused ~800 ms stalls on the owner's iPad. To find a cost on a device, use the dev panel's "Lattice parts" switches and "worst frame gap". Don't toggle `display`/`hidden` on overlay elements (like the Lattice card) during play; hide with `visibility`/`opacity` so they keep their layer. Don't read layout (`getBoundingClientRect`, `offsetWidth`) in per-frame code; cache it on open/resize or use a `ResizeObserver`. Desktop Chrome doesn't show these costs, so `npm run perf` won't catch them.
- **Symbols on iOS**: characters like ✳ ⚡ render as colour emoji unless followed by U+FE0E; use `glyph()` from `ui/dom.ts` (or an SVG icon). Changing numbers (timers, counts) in buttons need a fixed width, not just `tabular-nums`: the string length changes too.
- The Lattice overlay sits at `z-index: 50`, toasts at `80`, the dev panel at `100`.
