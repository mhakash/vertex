import type { GameState } from '../core/state';

/**
 * Gradual reveal rules. Once revealed, a key stays revealed forever.
 * UI elements check `state.revealed[key]` to decide visibility.
 */
export interface RevealRule {
  key: string;
  when: (s: GameState) => boolean;
  message?: string;
}

export const REVEALS: RevealRule[] = [
  { key: 'dot', when: (s) => s.stats.built.dot >= 1 },
  { key: 'energy', when: (s) => s.energy >= 0.5 },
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
  {
    key: 'triangle',
    when: (s) => s.stats.built.line >= 3,
    message: 'New form: Triangle',
  },
  {
    key: 'sell',
    when: (s) => s.stats.built.triangle >= 1,
    message: 'Shapes can be dissolved into Insight ◇',
  },
  {
    key: 'square',
    when: (s) => s.stats.built.triangle >= 2,
    message: 'New form: Square',
  },
  {
    key: 'theorems',
    when: (s) => s.stats.insightEarned > 0,
    message: 'Theorems can now be proven',
  },
];
