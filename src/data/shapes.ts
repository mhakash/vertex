/**
 * Shapes — loaded from `config/shapes.json` (edit that file to rebalance).
 * Field meanings are documented in `config/README.md`.
 *
 * Shape ids stay a TypeScript union because rendering has per-shape geometry
 * (`render/geometry.ts`); the JSON must define exactly these ids. Their order in
 * the JSON is the tier order (menus, unlock order, sim goals).
 */
import raw from './config/shapes.json';
import { counts, fail, num, obj, oneOf, str } from './check';

export type ShapeId =
  | 'dot'
  | 'line'
  | 'triangle'
  | 'square'
  | 'pentagon'
  | 'hexagon'
  | 'tetrahedron'
  | 'cube'
  | 'octahedron'
  | 'icosahedron'
  | 'dodecahedron'
  | 'circle'
  | 'sphere'
  | 'golden_spiral'
  | 'penrose'
  | 'koch'
  | 'sierpinski'
  | 'mandelbrot'
  | 'tesseract'
  | 'cell24'
  | 'cell600'
  | 'hypersphere';

const KNOWN_IDS: readonly ShapeId[] = [
  'dot', 'line', 'triangle', 'square', 'pentagon', 'hexagon', 'tetrahedron',
  'cube', 'octahedron', 'icosahedron', 'dodecahedron', 'circle', 'sphere',
  'golden_spiral', 'penrose', 'koch', 'sierpinski', 'mandelbrot',
  'tesseract', 'cell24', 'cell600', 'hypersphere',
];

export type ShapeGroup = 'origin' | 'plane' | 'solid' | 'limit' | 'pattern' | 'fractal' | 'hyper';
export const GROUPS: readonly ShapeGroup[] = ['origin', 'plane', 'solid', 'limit', 'pattern', 'fractal', 'hyper'];

export interface ShapeDef {
  id: ShapeId;
  name: string;
  plural: string;
  tier: number;
  group: ShapeGroup;
  description: string;
  /** Fixed, geometrically logical ingredient amounts. */
  recipe: Partial<Record<ShapeId, number>>;
  /** Energy cost = baseEnergy * energyGrowth ^ owned */
  baseEnergy: number;
  energyGrowth: number;
  /** Seconds to build in one slot (before speed bonuses). */
  buildTime: number;
  /** Energy per second, per unit owned. */
  production: number;
  /** Insight gained when dissolving one unit (0 = not sellable). */
  sellValue: number;
  color: string;
  /** Max number of instances drawn on the stage (extra ones are "implied" by recycling). */
  displayCap: number;
  /** Orbit band on the stage: [inner, outer] radius. */
  orbit: [number, number];
  /** Base angular speed (rad/s) of the orbit; sign = direction. */
  orbitSpeed: number;
  /** Drawn size on the stage. */
  size: number;
}

const F = 'shapes.json';
const root = obj(raw, F);
const groupsRaw = obj(root.groups, `${F} groups`);
const shapesRaw = obj(root.shapes, `${F} shapes`);

export const GROUP_NAMES = Object.fromEntries(
  GROUPS.map((g) => [g, str(groupsRaw[g], `${F} groups.${g}`)]),
) as Record<ShapeGroup, string>;

export const SHAPE_IDS = Object.keys(shapesRaw) as ShapeId[];
for (const id of SHAPE_IDS) oneOf(id, KNOWN_IDS, `${F} shapes`);
for (const id of KNOWN_IDS) if (!(id in shapesRaw)) fail(`${F} shapes`, `missing shape "${id}"`);

function parseShape(id: ShapeId, tier: number): ShapeDef {
  const w = `${F} shapes.${id}`;
  const d = obj(shapesRaw[id], w);
  const orbit = d.orbit;
  if (!Array.isArray(orbit) || orbit.length !== 2) fail(`${w}.orbit`, 'expected [inner, outer]');
  const recipe = counts(d.recipe, SHAPE_IDS, `${w}.recipe`);
  for (const k of Object.keys(recipe) as ShapeId[]) {
    if (SHAPE_IDS.indexOf(k) >= tier) fail(`${w}.recipe.${k}`, 'ingredients must come earlier in the list');
  }
  return {
    id,
    tier,
    name: str(d.name, `${w}.name`),
    plural: str(d.plural, `${w}.plural`),
    group: oneOf(d.group, GROUPS, `${w}.group`),
    description: str(d.description, `${w}.description`),
    recipe,
    baseEnergy: num(d.baseEnergy, `${w}.baseEnergy`, { min: 0 }),
    energyGrowth: num(d.energyGrowth, `${w}.energyGrowth`, { min: 1 }),
    buildTime: num(d.buildTime, `${w}.buildTime`, { min: 0 }),
    production: num(d.production, `${w}.production`, { min: 0 }),
    sellValue: num(d.sellValue, `${w}.sellValue`, { min: 0 }),
    color: str(d.color, `${w}.color`),
    displayCap: num(d.displayCap, `${w}.displayCap`, { min: 1, int: true }),
    orbit: [num(orbit[0], `${w}.orbit[0]`, { min: 0 }), num(orbit[1], `${w}.orbit[1]`, { min: 0 })],
    orbitSpeed: num(d.orbitSpeed, `${w}.orbitSpeed`),
    size: num(d.size, `${w}.size`, { min: 1 }),
  };
}

export const SHAPES = Object.fromEntries(SHAPE_IDS.map((id, tier) => [id, parseShape(id, tier)])) as Record<
  ShapeId,
  ShapeDef
>;

/** Shapes that are created through the Constructor (build slots). */
export const BUILDABLE: ShapeId[] = SHAPE_IDS.filter((id) => id !== 'dot');

export const SOLIDS: ShapeId[] = SHAPE_IDS.filter((id) => SHAPES[id].group === 'solid');
