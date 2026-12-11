# The Lattice (skill tree)

Files: `data/config/skills.json`, `data/skills.ts`, `core/skills.ts`, `ui/lattice.ts`.

## Data
- Node = `{ id, branch, ring, lane, requires[], maxRank (0 = endless), effects[], cost: {energy, insight, shapes: [base, growth]}, icon, revealKey? }`.
- Position: polar, `radius = ring × 145`, `angle = (node.angle ?? branchAngle) + lane × 100 / radius`. Check overlap in `.smoke/05-lattice-full.png`.
- Ranks must stay expensive (steep growth, long research): owner decision.
- Visibility: `open` (prerequisites met), `unknown` ("?", one step away), `hidden`. `revealKey` hides until that key is set.
- `unlock` effects switch on a feature: `repeat` (Automaton) or `quests` (Book of Problems, Insight ring 1, revealKey `quests`).

## Effects (declarative)
New effect kind: `Effect` union + `EFFECT_KINDS`/`parseEffect()` (`data/skills.ts`) → `apply()` (`core/skills.ts`) → `describeEffect()` → consume in `economy.ts`.

`mods(s)` is cached per state and keyed on `s.skillRev`: **anything that changes `s.skills` (or solves a quest with boons) must `s.skillRev++`**.
Quest rewards reuse these effect kinds (see `config/README.md` → quests.json).

## Timed research
- `buySkill()` pays and starts `state.research` (one at a time); `update()` advances it; `finishResearch()` adds the rank, bumps `skillRev`, emits `skill`. So `skill` = completed; `researchStart`/`researchCancel` mark the rest.
- `canBuySkill` is false while anything is proving. Duration: `sk.researchTime()` (economy.json `research`, node `time`). Dev "Finish builds"/instant builds apply too.
- Visuals: `animateResearch()` in the Lattice; top-bar button in `UI.frame()`.

## View (`ui/lattice.ts`)
- Own rAF loop while open (`frame()`): `view` eases toward `target`. WASD/arrows move `target` (tuned by `CAM`); drag sets both; wheel / +/- zoom at a point (`zoomAt`); two-finger pinch zooms and pans directly (`pinching` holds `sharpen()`), lifting one finger continues as a drag. Input listens on `.lattice-pan`.
- Camera = CSS transform on `.lattice-world` (whole SVG at world size, own GPU layer), never an SVG transform, so panning doesn't repaint. Zoom is baked into the SVG size (`setRaster`) once settled (`sharpen()`); CSS scale covers only the difference while easing.
- While open, `ui.update()`/`ui.frame()` skip the panels underneath.
- Detail card is positioned every frame by `placeCard()` via inline transform: no CSS `transform` animations on it. Hide it with the `closed` class (visibility), not `display`.
- Owner rejected edge-panning and mouse-move-without-drag: don't add them.
- iPad cost rules (no filters, no dashed long paths, no per-frame layout reads): see `pitfalls.md`.
