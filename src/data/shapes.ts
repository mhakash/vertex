export type ShapeId = 'dot' | 'line' | 'triangle' | 'square';

export const SHAPE_IDS: ShapeId[] = ['dot', 'line', 'triangle', 'square'];
/** Shapes that are created through the Constructor (build slots). */
export const BUILDABLE: ShapeId[] = ['line', 'triangle', 'square'];

export interface ShapeDef {
  id: ShapeId;
  name: string;
  plural: string;
  tier: number;
  description: string;
  /** Fixed, geometrically logical ingredient amounts. */
  recipe: Partial<Record<ShapeId, number>>;
  /** Energy cost = baseEnergy * energyGrowth ^ owned */
  baseEnergy: number;
  energyGrowth: number;
  /** Seconds to build in one slot. */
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
}

export const SHAPES: Record<ShapeId, ShapeDef> = {
  dot: {
    id: 'dot',
    name: 'Dot',
    plural: 'Dots',
    tier: 0,
    description: 'A point. No length, no width — only position.',
    recipe: {},
    baseEnergy: 0,
    energyGrowth: 1,
    buildTime: 0,
    production: 0.2,
    sellValue: 0,
    color: '#e8f4ff',
    displayCap: 64,
    orbit: [255, 390],
    orbitSpeed: 0.035,
  },
  line: {
    id: 'line',
    name: 'Line',
    plural: 'Lines',
    tier: 1,
    description: 'Two points, connected. The first dimension.',
    recipe: { dot: 2 },
    baseEnergy: 5,
    energyGrowth: 1.12,
    buildTime: 2,
    production: 1.2,
    sellValue: 1,
    color: '#7fdbff',
    displayCap: 36,
    orbit: [200, 290],
    orbitSpeed: 0.05,
  },
  triangle: {
    id: 'triangle',
    name: 'Triangle',
    plural: 'Triangles',
    tier: 2,
    description: 'Three edges enclose the first surface.',
    recipe: { line: 3 },
    baseEnergy: 40,
    energyGrowth: 1.13,
    buildTime: 5,
    production: 7,
    sellValue: 4,
    color: '#b69cff',
    displayCap: 22,
    orbit: [135, 210],
    orbitSpeed: -0.06,
  },
  square: {
    id: 'square',
    name: 'Square',
    plural: 'Squares',
    tier: 3,
    description: 'Two triangles, joined along a diagonal.',
    recipe: { triangle: 2 },
    baseEnergy: 350,
    energyGrowth: 1.14,
    buildTime: 12,
    production: 45,
    sellValue: 12,
    color: '#ffcf7a',
    displayCap: 14,
    orbit: [70, 128],
    orbitSpeed: 0.08,
  },
};

/** Auto-dot generator ("Pulse"), bought with Energy. */
export const PULSE = {
  baseCost: 15,
  growth: 1.55,
  dotsPerLevel: 0.5,
};
