# Game config — edit these files to balance Vertex

Every gameplay number lives in the JSON files in this folder. The TypeScript loaders
next to them (`../shapes.ts`, `../skills.ts`, `../rules.ts`, `../reveals.ts`) validate them
on load, so a typo fails loudly with its file and path, for example:

```
[config] skills.json node "point_density".effects[0].kind: "sparkDot" is not one of: prod, synergy, …
```

Workflow: edit JSON → `npm run sim` (balance timeline) → compare with `GAME_DESIGN.md` §10.
Under `npm run dev`, Vite reloads the page when a file is saved.

| File | What it holds |
| --- | --- |
| `economy.json` | starting resources, base slots, spark, tap, Pulse, Tempo, cost floors |
| `shapes.json` | the 13 shapes: recipe, costs, build time, production, sell value, stage look |
| `skills.json` | the Lattice: view layout, branches, and every node (effects, costs, position) |
| `reveals.json` | when each feature/shape is revealed to the player, and its toast message |
| `quests.json` | the Quests board size and every quest (goals, rewards, when it may appear) |

## economy.json

| Field | Meaning |
| --- | --- |
| `start.energy`, `start.insight` | resources in a new game |
| `start.shapes` | shapes in a new game, e.g. `{"dot": 5}` |
| `slots.base` | build slots before Lattice bonuses |
| `spark.dots` | Dots per click on the central point (before Lattice) |
| `spark.energy`, `spark.incomeShare` | Energy per click = `energy + income/s × (incomeShare + Lattice)` |
| `tap.dotEnergy` | Energy for tapping a Dot on the stage (other shapes give 1 s of their production) |
| `pulse.baseCost`, `pulse.growth` | Pulse level cost = `baseCost × growth^level` (Energy) |
| `pulse.dotsPerLevel` | Dots/s per Pulse level |
| `tempo.baseCost`, `tempo.growth` | Tempo level cost = `baseCost × growth^level` (Energy) |
| `tempo.speedPerLevel` | build speed = `1 + level × speedPerLevel` |
| `research.baseSeconds`, `research.perRing` | time to prove rank 1 of a node = `baseSeconds + perRing × (ring − 1)` (unless the node sets `time`) |
| `research.rankGrowth`, `research.maxSeconds` | each further rank takes ×`rankGrowth` longer, capped at `maxSeconds` |
| `floors.energyCostMultiplier` | shape Energy-cost discounts can't go below this (0.4 = at most −60%) |
| `floors.skillCostMultiplier` | Lattice cost discounts can't go below this |

## shapes.json

`groups` names the menu sections. `shapes` lists every shape **in tier order** (the order
is used for menus, unlocks and the sim's goals). The 13 ids are fixed in code because
each has its own geometry; to add a shape, see docs/stage.md → "Add a shape".

| Field | Meaning |
| --- | --- |
| `recipe` | ingredients consumed per build, e.g. `{"line": 3}`; ingredients must appear earlier |
| `baseEnergy`, `energyGrowth` | Energy cost = `baseEnergy × energyGrowth^owned × discounts` |
| `buildTime` | seconds per build in one slot, before speed bonuses |
| `production` | Energy/s per unit owned (Dots must stay 0: piles of Dots made Energy unlimited) |
| `sellValue` | Insight per unit dissolved (0 = can't be sold) |
| `group` | `origin`, `plane`, `solid`, `limit`, `pattern`, `fractal` or `hyper` (Lattice bonuses target groups; keep a group's shapes next to each other in the list, the build menu adds a heading at each group's first shape) |
| `color`, `size` | stage drawing |
| `displayCap` | max instances drawn on the stage (more are recycled) |
| `orbit`, `orbitSpeed` | stage orbit band `[inner, outer]` radius, and rad/s (sign = direction) |

Balance notes:
- Each shape produces ~2–5× the Energy of its ingredients, so building up is worth it, but it costs Energy (which scales with the number owned) and Constructor time.
- Build count is the real bottleneck: a Dodecahedron needs ~169 builds in total. Slots, repeat (Automaton) and speed (Tempo, Lattice) are the answer.
- Triangles are needed by almost everything, which makes them a constant management choice.

## skills.json

- `layout.ringSpacing` / `layout.laneSpacing`: px between rings, and px of sideways arc per lane unit.
- `branches.<id>`: `name`, `angle` (degrees, 0 = right, 90 = down), `color`. The seven ids are fixed. `forms` holds the discovery nodes.
- `nodes[]`: one entry per Lattice node.

| Node field | Meaning |
| --- | --- |
| `id`, `name`, `flavor`, `icon` | identity; `icon` is a shape id or a short glyph |
| `branch`, `ring`, `lane` | position: radius = `ring × ringSpacing`, sideways = `lane × laneSpacing` |
| `angle` | optional: degrees to place it at instead of its branch's angle (keeps the branch colour/name; for a node that needs a free spot) |
| `requires` | node ids that need at least one rank first |
| `maxRank` | number of ranks (`0` = endless) |
| `time` | optional: seconds to prove rank 1, instead of the ring-based default (discovery nodes use this) |
| `effects` | per-rank effects (they add up across ranks and nodes), see below |
| `cost` | `{"energy": [base, growth], "insight": [...], "shapes": {"cube": [...]}}`; rank r costs `base × growth^r` |
| `revealKey` | optional: the node is hidden until this reveal key is set |

Effect kinds (per rank):

| `kind` | Fields | Effect |
| --- | --- | --- |
| `prod` | `target`, `pct` | +pct Energy output; target = a shape id, `all` or a group (`plane`, `solid`, `pattern`, `fractal`, `hyper`, …) |
| `synergy` | `target` (`solid`/`all`), `pct` | +pct output per distinct shape type owned in that group |
| `buildSpeed` | `pct` | +pct build speed |
| `slots` | `n` | +n build slots |
| `sparkDots` | `n` | +n Dots per spark |
| `sparkEnergy` | `pct` | +pct of income released per spark |
| `pulse` | `pct` | +pct Pulse output |
| `tap` | `pct` | +pct Energy from tapping shapes |
| `sell` | `pct` | +pct Insight from dissolving |
| `insightRate` | `n` | +n Insight per second |
| `energyCost` | `target` (`all`/`plane`), `pct` | −pct shape Energy costs |
| `skillCost` | `pct` | −pct Lattice Energy & Insight costs |
| `unlock` | `feature` (`repeat`/`quests`) | unlocks repeat builds (⟲), or the Quests board |
| `discover` | `shape` | makes a sensed shape known: named and buildable. Needs `maxRank: 1`; one node per shape |

New effect kinds need code; see docs/lattice.md → "Effects".

Discovery: a shape that some node `discover`s stays an "Unknown form" (shown as "?", not buildable) after it's
sensed, until that node is proven. Give discovery nodes `revealKey` = the shape id so they appear when it's sensed.
Before it's proven, a discovery node shows a "?" and its own (riddle-like) `name`; after, the shape's name and icon.
Any node whose icon, shape costs or `prod` target names a still-unknown shape is hidden automatically.

## quests.json

`board` = how many quests can be open at once. `quests[]` is in **priority order**: when there's room, the first eligible
quest in the list joins the board. Keep them grouped by era.

```json
{"id": "honeycomb", "name": "The Honeycomb", "tier": "hard", "flavor": "…",
 "when": {"revealed": ["hexagon"], "built": {"line": 10}, "after": ["parallel_work"]},
 "goal": {"own": {"hexagon": 6}, "energy": 15000},
 "reward": {"insight": 70, "effects": [{"kind": "prod", "target": "plane", "pct": 0.02}]}}
```

| Field | Meaning |
| --- | --- |
| `tier` | `easy`, `hard` or `grind`: a design label for balancing (the sim prints it); not shown in the game |
| `when` | optional: `revealed` keys, lifetime `built` counts, quests solved first (`after`); all must hold |
| `goal` | one or more goals, shown in this order (below) |
| `flavor` | one line of mood; shown as the card's tooltip |
| `reward` | `energy`, `insight`, `shapes` (`{"hexagon": 3}`), `effects` (Lattice effect kinds except `discover`/`unlock`; permanent) |
| `icon` | optional: a shape id or glyph (default: the first shape a goal names) |

Goals (`*` = taken away when claimed; "since" = counted from when the quest appeared):

| Key | Example | Meaning |
| --- | --- | --- |
| `deliver`* | `{"triangle": 4}` | hand over these shapes |
| `energy`*, `insight`* | `4000` | donate this much |
| `build` | `{"square": 40}` | build this many since |
| `own` | `{"line": 30}` | hold this many at once |
| `know` | `["pentagon"]` | discover these shapes |
| `rank` | `{"euclid": 2}` | a Lattice node at this rank |
| `ranks` | `25` | Lattice ranks proven in total |
| `sell`, `sparks`, `taps` | `40` | shapes dissolved / center-point clicks / stage taps since |
| `pulse`, `tempo` | `2` | generator level |
| `rate` | `800` | Energy per second |
| `slots`, `repeating` | `2` | build slots / slots set to repeat at once |

A quest appears automatically only once every shape it names is known (a `know` shape only needs to be sensed),
and once the features its goals use are revealed (Pulse, Tempo, selling, repeat, its Lattice node). Rewards in Insight
wait until selling is revealed. So `when` is only needed for pacing, not to avoid spoilers.

## reveals.json

`rules` are checked in order. A shape's key (e.g. `"triangle"`) means it's *sensed*. Each `when` lists thresholds that must **all** be met:

```json
{"key": "pulse", "when": {"built": {"line": 2}}, "message": "Pulse — dots without clicking"}
```

- `built`: lifetime count made of each shape · `owned`: count currently held · `energy` / `insight`: current amount.
- `{"auto": "shapes", "except": [...], "message": "New form: {name}"}` adds one rule per buildable shape:
  it's revealed once each ingredient has been made (for Dots, the full recipe amount).
- Keys are read by the UI (`state.revealed[key]`), so renaming one needs a code change.
