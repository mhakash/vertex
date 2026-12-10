/**
 * Pure formulas. Everything balance-related lives here or in /data.
 */
import { PULSE, SHAPES, SHAPE_IDS, type ShapeId } from '../data/shapes';
import type { TheoremId } from '../data/theorems';
import type { GameState } from './state';

export const has = (s: GameState, id: TheoremId) => s.theorems.includes(id);

export function energyCost(s: GameState, id: ShapeId): number {
  const d = SHAPES[id];
  return d.baseEnergy * Math.pow(d.energyGrowth, Math.floor(s.shapes[id]));
}

export function recipeEntries(id: ShapeId): [ShapeId, number][] {
  return Object.entries(SHAPES[id].recipe) as [ShapeId, number][];
}

export function canAfford(s: GameState, id: ShapeId): boolean {
  if (s.energy < energyCost(s, id)) return false;
  return recipeEntries(id).every(([k, n]) => s.shapes[k] >= n);
}

export function productionMultiplier(s: GameState, id: ShapeId): number {
  let m = 1;
  if (id === 'line' && has(s, 'euclid')) m *= 2;
  if (id === 'triangle' && has(s, 'pythagoras')) m *= 2;
  if (has(s, 'golden_ratio')) m *= 1.618;
  return m;
}

/** Energy/s produced by ONE unit of a shape. */
export function unitProduction(s: GameState, id: ShapeId): number {
  return SHAPES[id].production * productionMultiplier(s, id);
}

/** Energy/s produced by all owned units of a shape. */
export function shapeProduction(s: GameState, id: ShapeId): number {
  return Math.floor(s.shapes[id]) * unitProduction(s, id);
}

export function energyPerSecond(s: GameState): number {
  return SHAPE_IDS.reduce((sum, id) => sum + shapeProduction(s, id), 0);
}

export function buildTime(s: GameState, id: ShapeId): number {
  let t = SHAPES[id].buildTime;
  if (has(s, 'triangulation')) t *= 0.75;
  return t;
}

export function slotCount(s: GameState): number {
  return 1 + (has(s, 'parallel') ? 1 : 0);
}

export function sparkAmount(s: GameState): number {
  return has(s, 'point_density') ? 2 : 1;
}

export function tapGain(s: GameState, id: ShapeId): number {
  return unitProduction(s, id) * (has(s, 'resonance') ? 3 : 1);
}

export function pulseRate(s: GameState): number {
  return s.pulseLevel * PULSE.dotsPerLevel;
}

export function pulseCost(s: GameState): number {
  return PULSE.baseCost * Math.pow(PULSE.growth, s.pulseLevel);
}
