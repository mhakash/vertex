import type { GameState } from '../core/state';

export type TheoremId =
  | 'point_density'
  | 'euclid'
  | 'automaton'
  | 'pythagoras'
  | 'resonance'
  | 'parallel'
  | 'triangulation'
  | 'descartes'
  | 'fibonacci'
  | 'golden_ratio'
  | 'honeycomb'
  | 'tessellation'
  | 'euler'
  | 'symmetry'
  | 'calculus'
  | 'plato'
  | 'pi';

export interface TheoremDef {
  id: TheoremId;
  name: string;
  effect: string;
  flavor: string;
  cost: number; // Insight
  reveal: (s: GameState) => boolean;
}

const built = (s: GameState) => s.stats.built;

export const THEOREMS: TheoremDef[] = [
  {
    id: 'point_density',
    name: 'Point Density',
    effect: 'Each spark creates 2 Dots.',
    flavor: 'Between any two points lies another.',
    cost: 2,
    reveal: () => true,
  },
  {
    id: 'euclid',
    name: "Euclid's First Postulate",
    effect: 'Lines produce ×2 Energy.',
    flavor: 'A straight line may be drawn between any two points.',
    cost: 4,
    reveal: () => true,
  },
  {
    id: 'automaton',
    name: 'Automaton',
    effect: 'Build slots can repeat their last build (⟲).',
    flavor: 'A procedure, followed without thought.',
    cost: 6,
    reveal: (s) => built(s).triangle >= 1,
  },
  {
    id: 'pythagoras',
    name: 'Pythagorean Theorem',
    effect: 'Triangles produce ×2 Energy.',
    flavor: 'a² + b² = c²',
    cost: 10,
    reveal: (s) => built(s).triangle >= 2,
  },
  {
    id: 'resonance',
    name: 'Resonance',
    effect: 'Tapping shapes on the stage yields ×3 Energy.',
    flavor: 'Every form has a frequency.',
    cost: 12,
    reveal: (s) => s.stats.insightEarned >= 6,
  },
  {
    id: 'parallel',
    name: 'Parallel Postulate',
    effect: '+1 build slot.',
    flavor: 'Two lines that never meet — two works at once.',
    cost: 18,
    reveal: (s) => built(s).triangle >= 3,
  },
  {
    id: 'triangulation',
    name: 'Triangulation',
    effect: 'Build time −25%.',
    flavor: 'Every polygon is a sum of triangles.',
    cost: 30,
    reveal: (s) => built(s).square >= 1,
  },
  {
    id: 'descartes',
    name: 'Cartesian Plane',
    effect: 'Squares produce ×2 Energy.',
    flavor: 'Every point, a pair of numbers.',
    cost: 40,
    reveal: (s) => built(s).square >= 1,
  },
  {
    id: 'fibonacci',
    name: 'Fibonacci Sequence',
    effect: 'Pulse creates ×2 Dots.',
    flavor: '1, 1, 2, 3, 5, 8, 13…',
    cost: 60,
    reveal: (s) => s.pulseLevel >= 4,
  },
  {
    id: 'golden_ratio',
    name: 'Golden Ratio φ',
    effect: 'Pentagons and Dodecahedra produce ×1.618 Energy.',
    flavor: '(1 + √5) / 2 — hidden in every pentagon.',
    cost: 90,
    reveal: (s) => built(s).pentagon >= 1,
  },
  {
    id: 'honeycomb',
    name: 'Honeycomb Conjecture',
    effect: 'Hexagons produce ×2 Energy.',
    flavor: 'Bees knew it first.',
    cost: 140,
    reveal: (s) => built(s).hexagon >= 1,
  },
  {
    id: 'tessellation',
    name: 'Tessellation',
    effect: '+1 build slot.',
    flavor: 'The plane, covered without gaps.',
    cost: 200,
    reveal: (s) => built(s).hexagon >= 1,
  },
  {
    id: 'euler',
    name: "Euler's Formula",
    effect: 'All solids produce ×2 Energy.',
    flavor: 'V − E + F = 2',
    cost: 350,
    reveal: (s) => built(s).tetrahedron >= 1,
  },
  {
    id: 'symmetry',
    name: 'Symmetry Group',
    effect: '+1 build slot.',
    flavor: 'Turn it, flip it — it remains.',
    cost: 600,
    reveal: (s) => built(s).cube >= 1 || built(s).octahedron >= 1,
  },
  {
    id: 'calculus',
    name: 'Calculus',
    effect: 'Build time −25%.',
    flavor: 'The infinitely small, summed.',
    cost: 1000,
    reveal: (s) => built(s).octahedron >= 1,
  },
  {
    id: 'plato',
    name: 'Platonic Ideal',
    effect: '+1 build slot.',
    flavor: 'Only five are perfect.',
    cost: 1200,
    reveal: (s) => built(s).icosahedron >= 1,
  },
  {
    id: 'pi',
    name: 'π',
    effect: 'Circles produce ×3.14 Energy.',
    flavor: '3.14159265358979…',
    cost: 1500,
    reveal: (s) => built(s).dodecahedron >= 1,
  },
];

export const THEOREM_MAP = Object.fromEntries(THEOREMS.map((t) => [t.id, t])) as Record<
  TheoremId,
  TheoremDef
>;
