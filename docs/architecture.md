# Architecture

## File map

```
index.html           shell: #topbar, #stage-wrap, #panels (#inventory + #menu), #toasts, #dev-panel
src/
  main.ts            wiring (Game, Stage, UI, Synth, DevTools), main loop + fps cap, autosave, visibility pause
  perf.ts            runtime counters (fps, JS ms/frame) → dev panel, window.vertexPerf
  style.css          all styles (CSS variables at :root)
  data/
    config/*.json    ★ every balance number (field reference: config/README.md)
                     economy (start, slots, spark, tap, Pulse, Tempo, floors) · shapes (13 shapes)
                     skills (Lattice layout, branches, nodes) · reveals (key → condition → toast)
                     quests (board size, every quest: when, goals, rewards)
    check.ts         validation: bad JSON throws "[config] file path: problem" at load
    shapes.ts rules.ts skills.ts reveals.ts quests.ts   load + validate the JSON → typed constants
  core/              game logic, DOM-free (the simulator runs it in Node)
    state.ts         GameState + createInitialState()
    game.ts          Game: actions (spark, startBuild, sell, buySkill, buyPulse, buyTempo…), update(dt), simulate()
    economy.ts       pure formulas: costs, production, build time, slots, spark/tap/pulse/sell, insight
    skills.ts        Lattice logic: cached modifiers (incl. solved quests' boons), costs, fog of war, effect text
    quests.ts        quest logic: eligibility, progress, goal/reward text (Game owns fillBoard/claimQuest)
    log.ts           event log: turns reveal/skill/quest events into log lines via game.log() (capped, saved)
    events.ts        typed emitter · save.ts localStorage save/export/import · format.ts fmt/fmtInt/fmtTime
  render/
    geometry.ts      SVG helpers, polygons, 3D/4D wireframes + projection, drawShape(), iconSvg()
    stage.ts         animated stage (see stage.md)
  ui/
    dom.ts           h(), reveal(), setText(), glyph()
    ui.ts            top bar, inventory, slots, build menu, toasts
    lattice.ts       skill tree overlay (see lattice.md)
    quests.ts        Quests tab: sealed hint, quest cards, solved list
    log.ts           Log tab: every logged event, newest first, unread lines marked
  audio/synth.ts     procedural Web Audio: pentatonic voices, echo, lowpass, ambience
  dev/devtools.ts    dev panel + window.vertex
scripts/             sim.ts (balance bot) · smoke.ts (browser test) · perf.ts (CPU per scenario)
```

## Data flow
- `GameState` is the single source of truth (plain JSON, saved as-is). Render/UI read it each frame or tick and keep no copy.
- All mutations go through `Game` methods (`game.spark()`, `startBuild(id)`, `buySkill(id)`…).
- `Game` emits events (`buildStart`, `buildComplete`, `sell`, `skill`, `reveal`, `fail`…); sound, toasts and stage effects subscribe. Announcements go through `game.log()` (`core/log.ts`): it appends to `state.log` and emits `log`, which the UI toasts — so every toast is also kept for the Log tab (`fail` warnings are toast-only). Keyed lines (e.g. "Quest ready") log once per save. `simulate()` sets `game.events.muted`, so time skips are silent.

## Main loop (`main.ts`)
- rAF loop; logic in fixed steps `TICK = 0.05s` via an accumulator (× `dev.speed`). Real dt capped at 0.25s: no catch-up after a hidden tab.
- `game.lag` = leftover accumulator; `game.jobProgress(job)` gives smooth progress between ticks.
- Render cap 60 fps, 30 in power saver (`settings.powerSaver`, which also drops the stage glow). Stage skipped while the Lattice is open. `ui.update()` ~10 Hz; `ui.frame()` (bars only) every frame.
- Power saver defaults on for touch devices (`pointer: coarse`) until the player presses ⚡ (`settings.powerSaverChosen`).
- Autosave every 10s, on `pagehide` and when hidden.

## Economy (`core/economy.ts`)
- Shape energy cost = `baseEnergy × energyGrowth^owned × costMultiplier` (owned = current count; consuming lowers costs).
- Production multiplier = `(1+shape%) × (1+all%) × (1+group%) × synergies`: same kind adds, different kinds multiply.
- Build time = `buildTime / (tempoSpeed × (1 + lattice buildSpeed))`. Slots = `1 + lattice slots` (max 5).
- Dots produce no Energy (otherwise Energy is unlimited). A spark gives Dots + Energy `1 + income × (2% + lattice)`.

## Discovery (sensed → known)
- **Sensed** when its reveal key is set (`reveals.json`); **known** once its `discover` node (branch `forms`) is proven. `sk.isKnown(s, id)` decides; shapes with no discovery node (Dot, Line) are known when sensed. `DISCOVERED_BY` (`data/skills.ts`) maps shape → node.
- Unknown shapes can't be built, show as a "?" Unknown form row (click → `lattice.focus(node)`), are hidden from inventory; Lattice nodes mentioning them are hidden.
- Dev "Reveal all" also proves every discovery node.

## Quests
- `state.quests.active` (id → counter snapshot, key order = board order) and `state.quests.done` (id → play time).
- `game.fillBoard()` runs every `update()` (and after a claim): while fewer than `board` are open, the first eligible quests
  in `quests.json` order join, each emitting `questNew`. "Since" goals subtract the snapshot taken then.
- `game.claimQuest(id)`: checks `qs.isComplete`, takes deliveries/donations, gives the reward, `s.skillRev++` if it has
  boons (they're applied in `mods()`), emits `questDone`. Dev "Solve board" uses the same path without taking anything.
- The board opens when `mods(s).quests` is true (a node with `{"kind": "unlock", "feature": "quests"}`).

## Save
- Pre-release, no migrations: on an incompatible change bump the key in `src/core/save.ts` and add the old one to `OLD_KEYS`.

## Small recipes
- **Reveal**: rule in `config/reveals.json`, then gate UI with `reveal(el, !!state.revealed[key])`.
- **Sound**: `Synth` method using `voice()` (sine, soft attack, warm register), rate-limited with `throttle()`, subscribed in `main.ts`.
- **Lattice node / shape**: see `lattice.md`, `stage.md`.
