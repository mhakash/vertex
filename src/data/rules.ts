/**
 * Global economy rules — loaded from `config/economy.json` (edit that file to rebalance).
 * Starting resources, spark/tap/pulse/tempo numbers, base slots and cost floors.
 */
import raw from './config/economy.json';
import { counts, num, obj } from './check';
import { SHAPE_IDS, type ShapeId } from './shapes';

const F = 'economy.json';
const r = obj(raw, F);
const sec = (k: string) => obj(r[k], `${F} ${k}`);
const n = (k: string, f: string, opts?: { min?: number; int?: boolean }) => num(sec(k)[f], `${F} ${k}.${f}`, opts);

export interface Rules {
  start: { energy: number; insight: number; shapes: Partial<Record<ShapeId, number>> };
  /** Build slots before any Lattice bonus. */
  slots: { base: number };
  /** Each spark: `dots` Dots and `energy + income × (incomeShare + Lattice)` Energy. */
  spark: { dots: number; energy: number; incomeShare: number };
  /** Tapping a Dot gives `dotEnergy`; other shapes give one second of their unit production. */
  tap: { dotEnergy: number };
  /** Auto-dot generator. Cost = baseCost × growth^level. */
  pulse: { baseCost: number; growth: number; dotsPerLevel: number };
  /** Construction speed. Cost = baseCost × growth^level; speed = 1 + level × speedPerLevel. */
  tempo: { baseCost: number; growth: number; speedPerLevel: number };
  /**
   * Proving a Lattice rank takes time (one at a time):
   * seconds = (node.time ?? baseSeconds + perRing × (ring − 1)) × rankGrowth^rank, capped at maxSeconds.
   */
  research: { baseSeconds: number; perRing: number; rankGrowth: number; maxSeconds: number };
  /** Discounts can never push costs below these multipliers. */
  floors: { energyCostMultiplier: number; skillCostMultiplier: number };
}

export const RULES: Rules = {
  start: {
    energy: n('start', 'energy', { min: 0 }),
    insight: n('start', 'insight', { min: 0 }),
    shapes: counts(sec('start').shapes ?? {}, SHAPE_IDS, `${F} start.shapes`),
  },
  slots: { base: n('slots', 'base', { min: 1, int: true }) },
  spark: {
    dots: n('spark', 'dots', { min: 0 }),
    energy: n('spark', 'energy', { min: 0 }),
    incomeShare: n('spark', 'incomeShare', { min: 0 }),
  },
  tap: { dotEnergy: n('tap', 'dotEnergy', { min: 0 }) },
  pulse: {
    baseCost: n('pulse', 'baseCost', { min: 0 }),
    growth: n('pulse', 'growth', { min: 1 }),
    dotsPerLevel: n('pulse', 'dotsPerLevel', { min: 0 }),
  },
  tempo: {
    baseCost: n('tempo', 'baseCost', { min: 0 }),
    growth: n('tempo', 'growth', { min: 1 }),
    speedPerLevel: n('tempo', 'speedPerLevel', { min: 0 }),
  },
  research: {
    baseSeconds: n('research', 'baseSeconds', { min: 0 }),
    perRing: n('research', 'perRing', { min: 0 }),
    rankGrowth: n('research', 'rankGrowth', { min: 1 }),
    maxSeconds: n('research', 'maxSeconds', { min: 0 }),
  },
  floors: {
    energyCostMultiplier: n('floors', 'energyCostMultiplier', { min: 0 }),
    skillCostMultiplier: n('floors', 'skillCostMultiplier', { min: 0 }),
  },
};
