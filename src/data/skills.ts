/**
 * THE LATTICE — the skill tree.
 *
 * A radial tree that grows out from the Origin. Each branch sits at an angle;
 * nodes sit on rings (distance from the center) and lanes (sideways offset).
 * Most nodes have several ranks with small, gradual effects. Costs mix
 * Energy, Insight and Shapes (shapes are consumed).
 *
 * maxRank 0 = endless (late-game sinks).
 */
import type { ShapeId } from './shapes';

export type BranchId = 'origin' | 'construction' | 'plane' | 'solids' | 'limits' | 'insight';

export interface Branch {
  id: BranchId;
  name: string;
  angle: number; // degrees, 0 = right, 90 = down
  color: string;
}

export const BRANCHES: Record<BranchId, Branch> = {
  construction: { id: 'construction', name: 'Construction', angle: -90, color: '#7fdbff' },
  plane: { id: 'plane', name: 'Plane', angle: -30, color: '#b69cff' },
  solids: { id: 'solids', name: 'Solids', angle: 30, color: '#ff8a65' },
  limits: { id: 'limits', name: 'Limits', angle: 90, color: '#ffe9a8' },
  insight: { id: 'insight', name: 'Insight', angle: 150, color: '#c9a7ff' },
  origin: { id: 'origin', name: 'Origin', angle: 210, color: '#e8f4ff' },
};

export type ProdTarget = ShapeId | 'all' | 'plane' | 'solid';

/** Effects are per rank and stack additively within a node and across nodes of the same kind. */
export type Effect =
  | { kind: 'prod'; target: ProdTarget; pct: number }
  | { kind: 'synergy'; target: 'solid' | 'all'; pct: number } // +pct per distinct shape type owned (of that group)
  | { kind: 'buildSpeed'; pct: number }
  | { kind: 'slots'; n: number }
  | { kind: 'sparkDots'; n: number }
  | { kind: 'sparkEnergy'; pct: number } // +pct of income per spark
  | { kind: 'pulse'; pct: number }
  | { kind: 'tap'; pct: number }
  | { kind: 'sell'; pct: number }
  | { kind: 'insightRate'; n: number } // Insight per second
  | { kind: 'energyCost'; target: 'all' | 'plane'; pct: number } // reduction
  | { kind: 'skillCost'; pct: number } // reduces Energy & Insight costs of skills
  | { kind: 'unlock'; feature: 'repeat' };

/** [base, growth] — cost at rank r = base * growth^r */
type Curve = [number, number];

export interface CostSpec {
  energy?: Curve;
  insight?: Curve;
  shapes?: Partial<Record<ShapeId, Curve>>;
}

export interface SkillNode {
  id: string;
  name: string;
  flavor: string;
  branch: BranchId;
  ring: number;
  lane: number;
  requires: string[];
  maxRank: number; // 0 = endless
  effects: Effect[];
  cost: CostSpec;
  /** Icon: a shape id, or a short glyph. */
  icon: ShapeId | string;
  /** Hidden until this reveal key is set (keeps future shapes a surprise). */
  revealKey?: string;
}

const N = (n: SkillNode) => n;

export const SKILLS: SkillNode[] = [
  // ───────────── ORIGIN: spark, pulse, touch ─────────────
  N({
    id: 'point_density', name: 'Point Density', flavor: 'Between any two points lies another.',
    branch: 'origin', ring: 1, lane: 0, requires: [], maxRank: 4, icon: 'dot',
    effects: [{ kind: 'sparkDots', n: 1 }],
    cost: { energy: [8, 3] },
  }),
  N({
    id: 'rhythm', name: 'Rhythm', flavor: 'A steady beat beneath everything.',
    branch: 'origin', ring: 2, lane: -0.6, requires: ['point_density'], maxRank: 5, icon: '♩',
    effects: [{ kind: 'pulse', pct: 0.2 }],
    cost: { energy: [60, 2.2], shapes: { dot: [20, 1.6] } },
  }),
  N({
    id: 'resonance', name: 'Resonance', flavor: 'Every form has a frequency.',
    branch: 'origin', ring: 2, lane: 0.6, requires: ['point_density'], maxRank: 5, icon: '≋',
    effects: [{ kind: 'tap', pct: 0.5 }],
    cost: { energy: [25, 2.2], shapes: { line: [2, 1.5] } },
  }),
  N({
    id: 'fibonacci', name: 'Fibonacci Sequence', flavor: '1, 1, 2, 3, 5, 8, 13…',
    branch: 'origin', ring: 3, lane: -0.6, requires: ['rhythm'], maxRank: 5, icon: '𝑓',
    effects: [{ kind: 'pulse', pct: 0.3 }],
    cost: { energy: [500, 2.6], insight: [4, 1.8], shapes: { pentagon: [1, 1.5] } },
  }),
  N({
    id: 'static_charge', name: 'Static Charge', flavor: 'Friction between points.',
    branch: 'origin', ring: 3, lane: 0.6, requires: ['resonance'], maxRank: 5, icon: '⚡',
    effects: [{ kind: 'sparkEnergy', pct: 0.01 }],
    cost: { energy: [150, 2.5], shapes: { triangle: [1, 1.6] } },
  }),
  N({
    id: 'harmonics', name: 'Harmonic Series', flavor: '1 + ½ + ⅓ + ¼ + … never ends.',
    branch: 'origin', ring: 4, lane: 0, requires: ['fibonacci', 'static_charge'], maxRank: 5, icon: '∿',
    effects: [{ kind: 'tap', pct: 1 }, { kind: 'sparkEnergy', pct: 0.01 }],
    cost: { energy: [8000, 2.4], insight: [15, 1.7], shapes: { hexagon: [1, 1.5] } },
  }),
  N({
    id: 'zeno', name: "Zeno's Paradox", flavor: 'Half the distance, forever.',
    branch: 'origin', ring: 5, lane: 0, requires: ['harmonics'], maxRank: 0, icon: '∞',
    effects: [{ kind: 'pulse', pct: 0.1 }],
    cost: { energy: [1e5, 1.8], insight: [20, 1.4] },
  }),

  // ───────────── CONSTRUCTION: speed, slots, automation ─────────────
  N({
    id: 'automaton', name: 'Automaton', flavor: 'A procedure, followed without thought.',
    branch: 'construction', ring: 1, lane: 0, requires: [], maxRank: 1, icon: '⟲',
    effects: [{ kind: 'unlock', feature: 'repeat' }],
    cost: { energy: [25, 1], shapes: { line: [4, 1] } },
  }),
  N({
    id: 'compass', name: 'Compass & Straightedge', flavor: 'The oldest tools of construction.',
    branch: 'construction', ring: 2, lane: -0.6, requires: ['automaton'], maxRank: 5, icon: '⊹',
    effects: [{ kind: 'buildSpeed', pct: 0.08 }],
    cost: { energy: [80, 2.2], shapes: { line: [3, 1.5] } },
  }),
  N({
    id: 'parallel', name: 'Parallel Postulate', flavor: 'Two lines that never meet — two works at once.',
    branch: 'construction', ring: 2, lane: 0.6, requires: ['automaton'], maxRank: 1, icon: '∥',
    effects: [{ kind: 'slots', n: 1 }],
    cost: { energy: [300, 1], insight: [8, 1], shapes: { triangle: [4, 1] } },
  }),
  N({
    id: 'triangulation', name: 'Triangulation', flavor: 'Every polygon is a sum of triangles.',
    branch: 'construction', ring: 3, lane: -0.6, requires: ['compass'], maxRank: 5, icon: 'triangle',
    effects: [{ kind: 'buildSpeed', pct: 0.08 }],
    cost: { energy: [1500, 2.3], insight: [4, 1.6], shapes: { square: [1, 1.6] } },
  }),
  N({
    id: 'tessellation', name: 'Tessellation', flavor: 'The plane, covered without gaps.',
    branch: 'construction', ring: 3, lane: 0.6, requires: ['parallel'], maxRank: 1, icon: 'hexagon',
    effects: [{ kind: 'slots', n: 1 }],
    cost: { energy: [8000, 1], insight: [60, 1], shapes: { hexagon: [2, 1] } },
  }),
  N({
    id: 'calculus', name: 'Calculus', flavor: 'The infinitely small, summed.',
    branch: 'construction', ring: 4, lane: -0.6, requires: ['triangulation'], maxRank: 5, icon: '∫',
    effects: [{ kind: 'buildSpeed', pct: 0.1 }],
    cost: { energy: [6e4, 2.4], insight: [30, 1.7], shapes: { tetrahedron: [1, 1.6] } },
  }),
  N({
    id: 'symmetry', name: 'Symmetry Group', flavor: 'Turn it, flip it — it remains.',
    branch: 'construction', ring: 4, lane: 0.6, requires: ['tessellation'], maxRank: 1, icon: 'cube',
    effects: [{ kind: 'slots', n: 1 }],
    cost: { energy: [1.5e5, 1], insight: [250, 1], shapes: { cube: [2, 1] } },
  }),
  N({
    id: 'clockwork', name: 'Clockwork', flavor: 'Gears within gears.',
    branch: 'construction', ring: 5, lane: -0.6, requires: ['calculus'], maxRank: 0, icon: '∞',
    effects: [{ kind: 'buildSpeed', pct: 0.04 }],
    cost: { energy: [3e5, 1.7], insight: [40, 1.4] },
  }),
  N({
    id: 'plato_ideal', name: 'Platonic Ideal', flavor: 'Only five are perfect.',
    branch: 'construction', ring: 5, lane: 0.6, requires: ['symmetry'], maxRank: 1, icon: 'icosahedron',
    effects: [{ kind: 'slots', n: 1 }],
    cost: { energy: [1e6, 1], insight: [600, 1], shapes: { icosahedron: [1, 1], dodecahedron: [1, 1] } },
  }),

  // ───────────── PLANE: flat shape production ─────────────
  N({
    id: 'euclid', name: "Euclid's Postulates", flavor: 'A straight line may be drawn between any two points.',
    branch: 'plane', ring: 1, lane: 0, requires: [], maxRank: 5, icon: 'line',
    effects: [{ kind: 'prod', target: 'line', pct: 0.3 }],
    cost: { energy: [15, 2.1], shapes: { line: [2, 1.5] } },
  }),
  N({
    id: 'pythagoras', name: 'Pythagorean Theorem', flavor: 'a² + b² = c²',
    branch: 'plane', ring: 2, lane: 0, requires: ['euclid'], maxRank: 5, icon: 'triangle',
    effects: [{ kind: 'prod', target: 'triangle', pct: 0.3 }],
    cost: { energy: [120, 2.2], insight: [1, 2], shapes: { triangle: [1, 1.5] } },
  }),
  N({
    id: 'descartes', name: 'Cartesian Plane', flavor: 'Every point, a pair of numbers.',
    branch: 'plane', ring: 3, lane: -0.6, requires: ['pythagoras'], maxRank: 5, icon: 'square',
    effects: [{ kind: 'prod', target: 'square', pct: 0.3 }],
    cost: { energy: [800, 2.3], insight: [3, 1.8], shapes: { square: [1, 1.5] } },
  }),
  N({
    id: 'thales', name: "Thales' Theorem", flavor: 'Any triangle in a semicircle is right.',
    branch: 'plane', ring: 3, lane: 0.6, requires: ['pythagoras'], maxRank: 5, icon: '◠',
    effects: [{ kind: 'energyCost', target: 'plane', pct: 0.06 }],
    cost: { energy: [600, 2.4], insight: [3, 1.8], shapes: { triangle: [2, 1.5] } },
  }),
  N({
    id: 'golden_ratio', name: 'Golden Ratio φ', flavor: '(1 + √5) / 2 — hidden in every pentagon.',
    branch: 'plane', ring: 4, lane: -1, requires: ['descartes'], maxRank: 5, icon: 'pentagon',
    effects: [{ kind: 'prod', target: 'pentagon', pct: 0.3 }, { kind: 'prod', target: 'dodecahedron', pct: 0.1 }],
    cost: { energy: [5000, 2.3], insight: [8, 1.8], shapes: { pentagon: [1, 1.5] } },
  }),
  N({
    id: 'honeycomb', name: 'Honeycomb Conjecture', flavor: 'Bees knew it first.',
    branch: 'plane', ring: 4, lane: 0, requires: ['descartes'], maxRank: 5, icon: 'hexagon',
    effects: [{ kind: 'prod', target: 'hexagon', pct: 0.3 }],
    cost: { energy: [1.2e4, 2.3], insight: [10, 1.8], shapes: { hexagon: [1, 1.5] } },
  }),
  N({
    id: 'wallpaper', name: 'Wallpaper Groups', flavor: 'Exactly seventeen ways to repeat a pattern.',
    branch: 'plane', ring: 4, lane: 1, requires: ['thales'], maxRank: 5, icon: '▦',
    effects: [{ kind: 'prod', target: 'plane', pct: 0.1 }],
    cost: { energy: [2e4, 2.4], insight: [15, 1.8], shapes: { square: [2, 1.5] } },
  }),
  N({
    id: 'infinite_plane', name: 'Infinite Plane', flavor: 'It goes on, in every direction.',
    branch: 'plane', ring: 5, lane: 0, requires: ['honeycomb', 'wallpaper'], maxRank: 0, icon: '∞',
    effects: [{ kind: 'prod', target: 'plane', pct: 0.05 }],
    cost: { energy: [1e5, 1.7], insight: [20, 1.4], shapes: { hexagon: [1, 1.25] } },
  }),

  // ───────────── SOLIDS ─────────────
  N({
    id: 'euler', name: "Euler's Formula", flavor: 'V − E + F = 2',
    branch: 'solids', ring: 1, lane: 0, requires: [], maxRank: 5, icon: 'tetrahedron', revealKey: 'tetrahedron',
    effects: [{ kind: 'prod', target: 'solid', pct: 0.2 }],
    cost: { energy: [1e4, 2.3], insight: [15, 1.7], shapes: { tetrahedron: [1, 1.5] } },
  }),
  N({
    id: 'duality', name: 'Duality', flavor: 'The cube and octahedron are each other’s mirror.',
    branch: 'solids', ring: 2, lane: 0, requires: ['euler'], maxRank: 5, icon: '⇄',
    effects: [{ kind: 'synergy', target: 'solid', pct: 0.03 }],
    cost: { energy: [4e4, 2.3], insight: [25, 1.7], shapes: { tetrahedron: [1, 1.4], triangle: [8, 1.4] } },
  }),
  N({
    id: 'fire', name: 'Element: Fire', flavor: 'Plato gave the sharp tetrahedron to fire.',
    branch: 'solids', ring: 3, lane: -1.6, requires: ['duality'], maxRank: 5, icon: 'tetrahedron',
    effects: [{ kind: 'prod', target: 'tetrahedron', pct: 0.4 }],
    cost: { energy: [2e4, 2.3], insight: [10, 1.7], shapes: { tetrahedron: [1, 1.5] } },
  }),
  N({
    id: 'earth', name: 'Element: Earth', flavor: 'The steady cube, to earth.',
    branch: 'solids', ring: 3, lane: -0.55, requires: ['duality'], maxRank: 5, icon: 'cube',
    effects: [{ kind: 'prod', target: 'cube', pct: 0.4 }],
    cost: { energy: [6e4, 2.3], insight: [20, 1.7], shapes: { cube: [1, 1.5] } },
  }),
  N({
    id: 'air', name: 'Element: Air', flavor: 'The octahedron, to air.',
    branch: 'solids', ring: 3, lane: 0.55, requires: ['duality'], maxRank: 5, icon: 'octahedron',
    effects: [{ kind: 'prod', target: 'octahedron', pct: 0.4 }],
    cost: { energy: [8e4, 2.3], insight: [25, 1.7], shapes: { octahedron: [1, 1.5] } },
  }),
  N({
    id: 'water', name: 'Element: Water', flavor: 'The flowing icosahedron, to water.',
    branch: 'solids', ring: 3, lane: 1.6, requires: ['duality'], maxRank: 5, icon: 'icosahedron',
    effects: [{ kind: 'prod', target: 'icosahedron', pct: 0.4 }],
    cost: { energy: [2e5, 2.3], insight: [40, 1.7], shapes: { icosahedron: [1, 1.5] } },
  }),
  N({
    id: 'aether', name: 'Element: Aether', flavor: 'And the dodecahedron — to the heavens.',
    branch: 'solids', ring: 4, lane: 0, requires: ['fire', 'earth', 'air', 'water'], maxRank: 5, icon: 'dodecahedron',
    effects: [{ kind: 'prod', target: 'dodecahedron', pct: 0.4 }, { kind: 'prod', target: 'solid', pct: 0.05 }],
    cost: { energy: [6e5, 2.3], insight: [80, 1.7], shapes: { dodecahedron: [1, 1.5] } },
  }),
  N({
    id: 'higher_dims', name: 'Higher Dimensions', flavor: 'What casts a cube as its shadow?',
    branch: 'solids', ring: 5, lane: 0, requires: ['aether'], maxRank: 0, icon: '∞',
    effects: [{ kind: 'prod', target: 'solid', pct: 0.05 }],
    cost: { energy: [2e6, 1.7], insight: [60, 1.4], shapes: { cube: [1, 1.25] } },
  }),

  // ───────────── LIMITS ─────────────
  N({
    id: 'pi', name: 'π', flavor: '3.14159265358979…',
    branch: 'limits', ring: 1, lane: 0, requires: [], maxRank: 5, icon: 'circle', revealKey: 'circle',
    effects: [{ kind: 'prod', target: 'circle', pct: 0.4 }],
    cost: { energy: [1e6, 2.3], insight: [50, 1.7], shapes: { circle: [1, 1.5] } },
  }),
  N({
    id: 'limit', name: 'The Limit', flavor: 'Approaching, never arriving.',
    branch: 'limits', ring: 2, lane: -0.6, requires: ['pi'], maxRank: 5, icon: 'lim',
    effects: [{ kind: 'prod', target: 'all', pct: 0.08 }],
    cost: { energy: [2e6, 2.4], insight: [100, 1.7], shapes: { circle: [1, 1.5] } },
  }),
  N({
    id: 'music_spheres', name: 'Music of the Spheres', flavor: 'The planets hum in ratios.',
    branch: 'limits', ring: 2, lane: 0.6, requires: ['pi'], maxRank: 5, icon: 'sphere', revealKey: 'complete',
    effects: [{ kind: 'prod', target: 'sphere', pct: 0.5 }, { kind: 'synergy', target: 'all', pct: 0.01 }],
    cost: { energy: [1e7, 2.2], insight: [200, 1.6], shapes: { sphere: [1, 1] } },
  }),
  N({
    id: 'asymptote', name: 'Asymptote', flavor: 'Closer, and closer, and closer…',
    branch: 'limits', ring: 3, lane: 0, requires: ['limit'], maxRank: 0, icon: '∞',
    effects: [{ kind: 'prod', target: 'all', pct: 0.03 }],
    cost: { energy: [5e6, 1.6], insight: [150, 1.35] },
  }),

  // ───────────── INSIGHT ─────────────
  N({
    id: 'dissolution', name: 'Dissolution', flavor: 'To understand a form, take it apart.',
    branch: 'insight', ring: 1, lane: 0, requires: [], maxRank: 5, icon: '◇', revealKey: 'sell',
    effects: [{ kind: 'sell', pct: 0.15 }],
    cost: { energy: [50, 2.2], shapes: { triangle: [2, 1.5] } },
  }),
  N({
    id: 'contemplation', name: 'Contemplation', flavor: 'Insight, arriving unbidden.',
    branch: 'insight', ring: 2, lane: -0.6, requires: ['dissolution'], maxRank: 5, icon: '◌',
    effects: [{ kind: 'insightRate', n: 0.02 }],
    cost: { energy: [400, 2.5], shapes: { square: [1, 1.6] } },
  }),
  N({
    id: 'conservation', name: 'Conservation', flavor: 'Nothing is lost, only transformed.',
    branch: 'insight', ring: 2, lane: 0.6, requires: ['dissolution'], maxRank: 5, icon: '⇌',
    effects: [{ kind: 'energyCost', target: 'all', pct: 0.04 }],
    cost: { energy: [1000, 2.4], insight: [5, 1.8] },
  }),
  N({
    id: 'axioms', name: 'Axiomatic Method', flavor: 'Begin with what must be true.',
    branch: 'insight', ring: 3, lane: -0.6, requires: ['contemplation'], maxRank: 5, icon: '⊢',
    effects: [{ kind: 'skillCost', pct: 0.05 }],
    cost: { energy: [1e4, 2.4], insight: [20, 1.8], shapes: { pentagon: [1, 1.5] } },
  }),
  N({
    id: 'induction', name: 'Proof by Induction', flavor: 'If one, then the next — then all.',
    branch: 'insight', ring: 3, lane: 0.6, requires: ['conservation'], maxRank: 5, icon: '⋯',
    effects: [{ kind: 'insightRate', n: 0.05 }],
    cost: { energy: [2e4, 2.4], insight: [20, 1.6], shapes: { hexagon: [1, 1.5] } },
  }),
  N({
    id: 'babel', name: 'Library of Babel', flavor: 'Every proof is already written somewhere.',
    branch: 'insight', ring: 4, lane: 0, requires: ['axioms', 'induction'], maxRank: 0, icon: '∞',
    effects: [{ kind: 'sell', pct: 0.05 }, { kind: 'insightRate', n: 0.02 }],
    cost: { energy: [1e5, 1.7], insight: [30, 1.4] },
  }),
];

export const SKILL_MAP: Record<string, SkillNode> = Object.fromEntries(SKILLS.map((n) => [n.id, n]));
