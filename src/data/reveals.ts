import type { GameState } from '../core/state';
import { BUILDABLE, SHAPES, type ShapeId } from './shapes';

/**
 * Gradual reveal rules. Once revealed, a key stays revealed forever.
 * UI elements check `state.revealed[key]` to decide visibility.
 */
export interface RevealRule {
  key: string;
  when: (s: GameState) => boolean;
  message?: string;
}

/** A shape is revealed once every ingredient has been made at least once. */
function shapeRule(id: ShapeId): RevealRule {
  const recipe = Object.entries(SHAPES[id].recipe) as [ShapeId, number][];
  return {
    key: id,
    when: (s) => recipe.every(([k, n]) => s.stats.built[k] >= (k === 'dot' ? n : 1)),
    message: `New form: ${SHAPES[id].name}`,
  };
}

export const REVEALS: RevealRule[] = [
  { key: 'dot', when: (s) => s.stats.built.dot >= 1 },
  { key: 'energy', when: (s) => s.energy >= 0.3 },
  {
    key: 'line',
    when: (s) => s.stats.built.dot >= 2,
    message: 'Two points can be joined — the Constructor awakens',
  },
  {
    key: 'pulse',
    when: (s) => s.stats.built.line >= 2,
    message: 'Pulse — dots without clicking',
  },
  ...BUILDABLE.filter((id) => id !== 'line' && id !== 'sphere').map(shapeRule),
  {
    key: 'sell',
    when: (s) => s.stats.built.triangle >= 1,
    message: 'Shapes can be dissolved into Insight ◇',
  },
  {
    key: 'lattice',
    when: (s) => s.stats.built.line >= 1,
    message: 'The Lattice opens — a tree of everything provable',
  },
  {
    key: 'tempo',
    when: (s) => s.stats.built.square >= 1,
    message: 'Tempo — quicken the Constructor',
  },
  {
    // The final goal is shown early so the player has something to aim at.
    key: 'sphere',
    when: (s) => s.stats.built.tetrahedron >= 1,
    message: 'A final form is sensed: the Sphere',
  },
  {
    key: 'complete',
    when: (s) => s.stats.built.sphere >= 1,
    message: '✦ The Perfect Sphere is complete ✦',
  },
];
