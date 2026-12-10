/**
 * Pure formulas. All balance numbers come from /data (JSON in data/config).
 * Skill-tree bonuses come in through `mods(s)` (see core/skills.ts).
 */
import { RULES } from '../data/rules';
import { SHAPES, SHAPE_IDS, SOLIDS, type ShapeId } from '../data/shapes';
import { isKnown, mods } from './skills';
import type { GameState } from './state';

export function energyCostMultiplier(s: GameState, id: ShapeId): number {
  const m = mods(s);
  let red = m.energyCost.all;
  if (SHAPES[id].group === 'plane') red += m.energyCost.plane;
  return Math.max(RULES.floors.energyCostMultiplier, 1 - red);
}

export function energyCost(s: GameState, id: ShapeId): number {
  const d = SHAPES[id];
  return d.baseEnergy * Math.pow(d.energyGrowth, Math.floor(s.shapes[id])) * energyCostMultiplier(s, id);
}

export function recipeEntries(id: ShapeId): [ShapeId, number][] {
  return Object.entries(SHAPES[id].recipe) as [ShapeId, number][];
}

export function canAfford(s: GameState, id: ShapeId): boolean {
  if (!isKnown(s, id)) return false;
  if (s.energy < energyCost(s, id)) return false;
  return recipeEntries(id).every(([k, n]) => s.shapes[k] >= n);
}

const typesOwned = (s: GameState, ids: ShapeId[]) => ids.filter((id) => s.shapes[id] >= 1).length;

/**
 * Bonuses of the same kind add up; different kinds multiply:
 * (1 + shape%) × (1 + group%) × (1 + all%) × synergies
 */
export function productionMultiplier(s: GameState, id: ShapeId): number {
  const m = mods(s);
  const group = SHAPES[id].group;
  let mult = (1 + (m.prod[id] ?? 0)) * (1 + (m.prod.all ?? 0));
  if (group === 'plane') mult *= 1 + (m.prod.plane ?? 0);
  if (SOLIDS.includes(id)) {
    mult *= 1 + (m.prod.solid ?? 0);
    if (m.synergy.solid) mult *= 1 + m.synergy.solid * typesOwned(s, SOLIDS);
  }
  if (m.synergy.all) mult *= 1 + m.synergy.all * typesOwned(s, SHAPE_IDS);
  return mult;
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

/** Total construction speed multiplier (Tempo × Lattice). */
export function buildSpeed(s: GameState): number {
  return tempoSpeed(s) * (1 + mods(s).buildSpeed);
}

export function buildTime(s: GameState, id: ShapeId): number {
  return SHAPES[id].buildTime / buildSpeed(s);
}

export function slotCount(s: GameState): number {
  return RULES.slots.base + mods(s).slots;
}

export function canRepeat(s: GameState): boolean {
  return mods(s).repeat;
}

/** Construction speed multiplier from Tempo levels. */
export function tempoSpeed(s: GameState, level = s.tempoLevel): number {
  return 1 + level * RULES.tempo.speedPerLevel;
}

export function tempoCost(s: GameState): number {
  return RULES.tempo.baseCost * Math.pow(RULES.tempo.growth, s.tempoLevel);
}

export function sparkAmount(s: GameState): number {
  return RULES.spark.dots + mods(s).sparkDots;
}

/** Each spark also releases a little Energy (stays relevant: % of income). */
export function sparkEnergy(s: GameState): number {
  return RULES.spark.energy + energyPerSecond(s) * (RULES.spark.incomeShare + mods(s).sparkEnergy);
}

export function tapGain(s: GameState, id: ShapeId): number {
  const base = id === 'dot' ? RULES.tap.dotEnergy : unitProduction(s, id);
  return base * (1 + mods(s).tap);
}

export function pulseRate(s: GameState, level = s.pulseLevel): number {
  return level * RULES.pulse.dotsPerLevel * (1 + mods(s).pulse);
}

export function pulseCost(s: GameState): number {
  return RULES.pulse.baseCost * Math.pow(RULES.pulse.growth, s.pulseLevel);
}

export function sellValue(s: GameState, id: ShapeId): number {
  return SHAPES[id].sellValue * (1 + mods(s).sell);
}

export function insightRate(s: GameState): number {
  return mods(s).insightRate;
}
