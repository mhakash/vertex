import type { GameState } from '../core/state';

export type TheoremId =
  | 'point_density'
  | 'euclid'
  | 'automaton'
  | 'pythagoras'
  | 'resonance'
  | 'triangulation'
  | 'parallel'
  | 'golden_ratio';

export interface TheoremDef {
  id: TheoremId;
  name: string;
  effect: string;
  flavor: string;
  cost: number; // Insight
  reveal: (s: GameState) => boolean;
}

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
    cost: 8,
    reveal: (s) => s.stats.built.triangle >= 1,
  },
  {
    id: 'pythagoras',
    name: 'Pythagorean Theorem',
    effect: 'Triangles produce ×2 Energy.',
    flavor: 'a² + b² = c²',
    cost: 10,
    reveal: (s) => s.stats.built.triangle >= 2,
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
    id: 'triangulation',
    name: 'Triangulation',
    effect: 'Build time −25%.',
    flavor: 'Every polygon is a sum of triangles.',
    cost: 15,
    reveal: (s) => s.stats.built.triangle >= 3,
  },
  {
    id: 'parallel',
    name: 'Parallel Postulate',
    effect: '+1 build slot.',
    flavor: 'Two lines that never meet — two works at once.',
    cost: 20,
    reveal: (s) => s.stats.built.triangle >= 3,
  },
  {
    id: 'golden_ratio',
    name: 'Golden Ratio φ',
    effect: 'All production ×1.618.',
    flavor: '(1 + √5) / 2',
    cost: 50,
    reveal: (s) => s.stats.built.square >= 1,
  },
];

export const THEOREM_MAP = Object.fromEntries(THEOREMS.map((t) => [t.id, t])) as Record<
  TheoremId,
  TheoremDef
>;
