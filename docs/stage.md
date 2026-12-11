# Stage and shapes

Files: `render/stage.ts`, `render/geometry.ts`, `data/config/shapes.json`, `data/shapes.ts`.

## Stage behaviour (owner-requested; keep)
- One SVG instance pool per shape, capped at `displayCap`. Above the cap instances are **recycled**: a new one emerges from the center while an old one fades. Consumed shapes fly into the center; replacements fade in. A slow "shimmer" keeps swapping instances.
- Instances move in **orbit bands** (`orbit: [inner, outer]`), each with its own radius, speed, wobble; new ones go in the largest angular gap. No single rings (owner found them "weird").
- **The center point splits per running build** (`BuildNode` in `stage.ts`): 0–1 builds = one point at the center with the progress ring and self-drawing outline; 2+ = one smaller point per build (side by side for 2, then round a small circle; `SPLIT_R`/`SPLIT_S`), each with its own ring and outline. They glide apart and merge back; a finished build holds its place `HOLD` s so repeat restarts don't reshuffle. Consumed shapes fly into the point of the build that used them; tap rings start at the touched point.
- Everything glowing lives inside the one `glow-stage` group (see pitfalls: heat).

## Geometry
- 3D solids: `MODELS` (vertices; edges by minimum distance), projected each frame by `update3D()`; back edges dimmer.
- 4D models (Tesseract, 24-cell, 600-cell, Hypersphere) rotate in 4D (angles tied to the 3D ones), then perspective-project to 3D. >300 edges (600-cell) → hairlines. The 600-cell costs ~0.17 ms/frame each on a laptop: keep its `displayCap` low.
- Flat non-polygons (Golden Spiral, Penrose, Koch, Mandelbrot): `PATHS_2D`. Polygons: `POLYGON_SIDES`. Special cases: branch in `drawShape()`.

## Add a shape
1. `data/shapes.ts`: id in `ShapeId` and `KNOWN_IDS`; entry in `config/shapes.json` next to its group (order = tier), with a logical recipe.
2. `geometry.ts`: `POLYGON_SIDES`, `MODELS` or `PATHS_2D` (or a `drawShape()` branch).
3. `stage.ts` → `place()`: rotation style if the default is wrong.
4. Reveal rule in `config/reveals.json`; discovery node in the `forms` branch of `config/skills.json`.
5. Add it to the smoke test's late-stage counts; consider Lattice nodes that use it. Run `npm run sim` and `npm run smoke`.
