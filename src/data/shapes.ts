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
  | 'sphere';

export type ShapeGroup = 'origin' | 'plane' | 'solid' | 'limit';

export const GROUP_NAMES: Record<ShapeGroup, string> = {
  origin: 'Origin',
  plane: 'Plane',
  solid: 'Solids',
  limit: 'Limits',
};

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

type Def = Omit<ShapeDef, 'id' | 'tier'>;

/**
 * Balance notes
 * - Each shape produces ~2–5× the Energy of its ingredients, so building up is
 *   worth it — but costs Energy (scaling with owned) and Constructor time.
 * - Build count is the real bottleneck: a Dodecahedron needs ~169 builds in
 *   total. Slots, repeat (Automaton) and speed (Tempo, Theorems) are the answer.
 * - Triangles are demanded by almost everything → a constant management choice.
 * Run `npm run sim` to see a bot's progression timeline after changing numbers.
 */
const DEFS: Record<ShapeId, Def> = {
  dot: {
    name: 'Dot', plural: 'Dots', group: 'origin',
    description: 'A point. No length, no width — only position.',
    recipe: {}, baseEnergy: 0, energyGrowth: 1, buildTime: 0,
    production: 0, sellValue: 0,
    color: '#e8f4ff', displayCap: 64, orbit: [290, 400], orbitSpeed: 0.035, size: 16,
  },
  line: {
    name: 'Line', plural: 'Lines', group: 'plane',
    description: 'Two points, connected. The first dimension.',
    recipe: { dot: 2 }, baseEnergy: 6, energyGrowth: 1.1, buildTime: 3,
    production: 0.5, sellValue: 1,
    color: '#7fdbff', displayCap: 36, orbit: [240, 345], orbitSpeed: 0.05, size: 17,
  },
  triangle: {
    name: 'Triangle', plural: 'Triangles', group: 'plane',
    description: 'Three edges enclose the first surface.',
    recipe: { line: 3 }, baseEnergy: 35, energyGrowth: 1.1, buildTime: 6,
    production: 2.2, sellValue: 3,
    color: '#b69cff', displayCap: 22, orbit: [190, 300], orbitSpeed: -0.06, size: 19,
  },
  square: {
    name: 'Square', plural: 'Squares', group: 'plane',
    description: 'Two triangles, joined along a diagonal.',
    recipe: { triangle: 2 }, baseEnergy: 180, energyGrowth: 1.11, buildTime: 10,
    production: 8, sellValue: 7,
    color: '#ffcf7a', displayCap: 14, orbit: [150, 255], orbitSpeed: 0.07, size: 16,
  },
  pentagon: {
    name: 'Pentagon', plural: 'Pentagons', group: 'plane',
    description: 'A square crowned with a triangle. Its diagonals hide the golden ratio.',
    recipe: { square: 1, triangle: 1 }, baseEnergy: 1200, energyGrowth: 1.12, buildTime: 15,
    production: 22, sellValue: 11,
    color: '#7dffb0', displayCap: 10, orbit: [140, 240], orbitSpeed: -0.05, size: 17,
  },
  hexagon: {
    name: 'Hexagon', plural: 'Hexagons', group: 'plane',
    description: 'Six triangles around a point. Nature’s most efficient tiling.',
    recipe: { triangle: 6 }, baseEnergy: 3500, energyGrowth: 1.12, buildTime: 20,
    production: 45, sellValue: 24,
    color: '#ff9ad5', displayCap: 10, orbit: [130, 230], orbitSpeed: 0.045, size: 17,
  },
  tetrahedron: {
    name: 'Tetrahedron', plural: 'Tetrahedra', group: 'solid',
    description: 'Four triangular faces. The simplest solid.',
    recipe: { triangle: 4 }, baseEnergy: 7000, energyGrowth: 1.13, buildTime: 25,
    production: 40, sellValue: 15,
    color: '#ff8a65', displayCap: 8, orbit: [170, 285], orbitSpeed: -0.04, size: 19,
  },
  cube: {
    name: 'Cube', plural: 'Cubes', group: 'solid',
    description: 'Six square faces. Order in three dimensions.',
    recipe: { square: 6 }, baseEnergy: 30000, energyGrowth: 1.14, buildTime: 40,
    production: 140, sellValue: 50,
    color: '#6fa8ff', displayCap: 8, orbit: [125, 225], orbitSpeed: 0.035, size: 17,
  },
  octahedron: {
    name: 'Octahedron', plural: 'Octahedra', group: 'solid',
    description: 'Eight triangular faces — two pyramids, base to base.',
    recipe: { triangle: 8 }, baseEnergy: 50000, energyGrowth: 1.14, buildTime: 45,
    production: 100, sellValue: 32,
    color: '#e6ff7a', displayCap: 6, orbit: [150, 260], orbitSpeed: -0.035, size: 19,
  },
  icosahedron: {
    name: 'Icosahedron', plural: 'Icosahedra', group: 'solid',
    description: 'Twenty triangular faces. The shape of many viruses.',
    recipe: { triangle: 20 }, baseEnergy: 180000, energyGrowth: 1.15, buildTime: 70,
    production: 280, sellValue: 85,
    color: '#5ff2d6', displayCap: 6, orbit: [120, 210], orbitSpeed: 0.03, size: 20,
  },
  dodecahedron: {
    name: 'Dodecahedron', plural: 'Dodecahedra', group: 'solid',
    description: 'Twelve pentagonal faces. Plato gave it to the cosmos.',
    recipe: { pentagon: 12 }, baseEnergy: 6e5, energyGrowth: 1.15, buildTime: 90,
    production: 500, sellValue: 160,
    color: '#ff6b8b', displayCap: 5, orbit: [115, 200], orbitSpeed: -0.028, size: 21,
  },
  circle: {
    name: 'Circle', plural: 'Circles', group: 'limit',
    description: 'A center, a radius, and polygons without end.',
    recipe: { dot: 1, line: 1, hexagon: 6 }, baseEnergy: 1e6, energyGrowth: 1.16, buildTime: 100,
    production: 600, sellValue: 170,
    color: '#ffffff', displayCap: 5, orbit: [105, 180], orbitSpeed: 0.025, size: 17,
  },
  sphere: {
    name: 'Sphere', plural: 'Spheres', group: 'limit',
    description: 'Every solid, and the circle, made perfect. The final form.',
    recipe: { circle: 1, tetrahedron: 1, cube: 1, octahedron: 1, icosahedron: 1, dodecahedron: 1 },
    baseEnergy: 4e6, energyGrowth: 1.3, buildTime: 300,
    production: 5000, sellValue: 0,
    color: '#ffe9a8', displayCap: 3, orbit: [100, 140], orbitSpeed: 0.02, size: 24,
  },
};

export const SHAPE_IDS = Object.keys(DEFS) as ShapeId[];

export const SHAPES = Object.fromEntries(
  SHAPE_IDS.map((id, tier) => [id, { id, tier, ...DEFS[id] }]),
) as Record<ShapeId, ShapeDef>;

/** Shapes that are created through the Constructor (build slots). */
export const BUILDABLE: ShapeId[] = SHAPE_IDS.filter((id) => id !== 'dot');

export const SOLIDS: ShapeId[] = ['tetrahedron', 'cube', 'octahedron', 'icosahedron', 'dodecahedron'];

/** Auto-dot generator ("Pulse"), bought with Energy. */
export const PULSE = {
  baseCost: 15,
  growth: 1.85,
  dotsPerLevel: 0.5,
};

/** Construction speed upgrade ("Tempo"), bought with Energy. */
export const TEMPO = {
  baseCost: 500,
  growth: 2.6,
  speedPerLevel: 0.1,
};
