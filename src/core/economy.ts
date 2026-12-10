/**
 * Pure formulas. Everything balance-related lives here or in /data.
 */
import { PULSE, SHAPES, SHAPE_IDS, SOLIDS, TEMPO, type ShapeId } from '../data/shapes';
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
  if (id === 'square' && has(s, 'descartes')) m *= 2;
  if ((id === 'pentagon' || id === 'dodecahedron') && has(s, 'golden_ratio')) m *= 1.618;
  if (id === 'hexagon' && has(s, 'honeycomb')) m *= 2;
  if (SOLIDS.includes(id) && has(s, 'euler')) m *= 2;
  if (id === 'circle' && has(s, 'pi')) m *= Math.PI;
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
  if (has(s, 'calculus')) t *= 0.75;
  return t / tempoSpeed(s);
}

export function slotCount(s: GameState): number {
  return 1 + (['parallel', 'tessellation', 'symmetry', 'plato'] as TheoremId[]).filter((id) => has(s, id)).length;
}

/** Construction speed multiplier from Tempo levels. */
export function tempoSpeed(s: GameState, level = s.tempoLevel): number {
  return 1 + level * TEMPO.speedPerLevel;
}

export function tempoCost(s: GameState): number {
  return TEMPO.baseCost * Math.pow(TEMPO.growth, s.tempoLevel);
}

export function sparkAmount(s: GameState): number {
  return has(s, 'point_density') ? 2 : 1;
}

/** Each spark also releases a little Energy (stays relevant: +2% of income). */
export function sparkEnergy(s: GameState): number {
  return 1 + energyPerSecond(s) * 0.02;
}

export function tapGain(s: GameState, id: ShapeId): number {
  const base = id === 'dot' ? 0.5 : unitProduction(s, id);
  return base * (has(s, 'resonance') ? 3 : 1);
}

export function pulseRate(s: GameState, level = s.pulseLevel): number {
  return level * PULSE.dotsPerLevel * (has(s, 'fibonacci') ? 2 : 1);
}

export function pulseCost(s: GameState): number {
  return PULSE.baseCost * Math.pow(PULSE.growth, s.pulseLevel);
}
