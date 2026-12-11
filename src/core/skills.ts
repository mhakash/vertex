/**
 * Pure skill-tree logic: aggregated modifiers, costs, availability.
 */
import { DISCOVERED_BY, SKILLS, SKILL_MAP, discoveryOf, type Effect, type ProdTarget, type SkillNode } from '../data/skills';
import { QUEST_MAP } from '../data/quests';
import { RULES } from '../data/rules';
import { GROUP_NAMES, GROUPS, SHAPES, type ShapeGroup, type ShapeId } from '../data/shapes';
import type { GameState, ShapeCounts } from './state';

export interface Mods {
  prod: Partial<Record<ProdTarget, number>>;
  synergy: { solid: number; all: number };
  buildSpeed: number;
  slots: number;
  sparkDots: number;
  sparkEnergy: number;
  pulse: number;
  tap: number;
  sell: number;
  insightRate: number;
  energyCost: { all: number; plane: number };
  skillCost: number;
  repeat: boolean;
  /** The Quests board is open (a Lattice node unlocks it). */
  quests: boolean;
}

function emptyMods(): Mods {
  return {
    prod: {},
    synergy: { solid: 0, all: 0 },
    buildSpeed: 0,
    slots: 0,
    sparkDots: 0,
    sparkEnergy: 0,
    pulse: 0,
    tap: 0,
    sell: 0,
    insightRate: 0,
    energyCost: { all: 0, plane: 0 },
    skillCost: 0,
    repeat: false,
    quests: false,
  };
}

function apply(m: Mods, e: Effect, ranks: number): void {
  switch (e.kind) {
    case 'prod':
      m.prod[e.target] = (m.prod[e.target] ?? 0) + e.pct * ranks;
      break;
    case 'synergy':
      m.synergy[e.target] += e.pct * ranks;
      break;
    case 'buildSpeed':
      m.buildSpeed += e.pct * ranks;
      break;
    case 'slots':
      m.slots += e.n * ranks;
      break;
    case 'sparkDots':
      m.sparkDots += e.n * ranks;
      break;
    case 'sparkEnergy':
      m.sparkEnergy += e.pct * ranks;
      break;
    case 'pulse':
      m.pulse += e.pct * ranks;
      break;
    case 'tap':
      m.tap += e.pct * ranks;
      break;
    case 'sell':
      m.sell += e.pct * ranks;
      break;
    case 'insightRate':
      m.insightRate += e.n * ranks;
      break;
    case 'energyCost':
      m.energyCost[e.target] += e.pct * ranks;
      break;
    case 'skillCost':
      m.skillCost += e.pct * ranks;
      break;
    case 'unlock':
      if (ranks > 0) m[e.feature] = true;
      break;
    case 'discover':
      break; // read directly via isKnown()
  }
}

// Cache per state object + revision (skills and solved quests change rarely, mods are read every tick).
const cache = new WeakMap<GameState, { rev: number; mods: Mods }>();

export function mods(s: GameState): Mods {
  const hit = cache.get(s);
  if (hit && hit.rev === s.skillRev) return hit.mods;
  const m = emptyMods();
  for (const [id, rank] of Object.entries(s.skills)) {
    const node = SKILL_MAP[id];
    if (!node || rank <= 0) continue;
    for (const e of node.effects) apply(m, e, rank);
  }
  // Solved quests give small permanent boons through the same effect kinds.
  for (const id of Object.keys(s.quests.done)) {
    for (const e of QUEST_MAP[id]?.reward.effects ?? []) apply(m, e, 1);
  }
  cache.set(s, { rev: s.skillRev, mods: m });
  return m;
}

// ───────────────────────── availability ─────────────────────────

export const rankOf = (s: GameState, id: string) => s.skills[id] ?? 0;
export const isMaxed = (s: GameState, n: SkillNode) => n.maxRank > 0 && rankOf(s, n.id) >= n.maxRank;
export const prereqsMet = (s: GameState, n: SkillNode) => n.requires.every((r) => rankOf(s, r) > 0);

/** A shape is known once its discovery node is proven (shapes without one are known from the start). */
export function isKnown(s: GameState, id: ShapeId): boolean {
  const node = DISCOVERED_BY[id];
  return !node || rankOf(s, node) > 0;
}

/** Shapes a node shows (icon, costs, targets): it stays hidden until they're all known, so it can't spoil them. */
const mentionCache = new Map<string, ShapeId[]>();
function mentions(n: SkillNode): ShapeId[] {
  let m = mentionCache.get(n.id);
  if (m) return m;
  const set = new Set<ShapeId>();
  if (n.icon in SHAPES) set.add(n.icon as ShapeId);
  for (const k of Object.keys(n.cost.shapes ?? {})) set.add(k as ShapeId);
  for (const e of n.effects) if (e.kind === 'prod' && e.target in SHAPES) set.add(e.target as ShapeId);
  set.delete(discoveryOf(n) as ShapeId); // a discovery node is about its (still unknown) shape
  m = [...set];
  mentionCache.set(n.id, m);
  return m;
}

/**
 * Visibility ("fog of war"):
 *  - 'open'    : prerequisites met → fully shown
 *  - 'unknown' : one step away (a prerequisite is open but unbought) → shown as "?"
 *  - 'hidden'  : further away, or its reveal key isn't set yet
 */
export type Visibility = 'open' | 'unknown' | 'hidden';

export function visibility(s: GameState, n: SkillNode): Visibility {
  if (n.revealKey && !s.revealed[n.revealKey]) return 'hidden';
  if (!mentions(n).every((id) => isKnown(s, id))) return 'hidden';
  if (prereqsMet(s, n)) return 'open';
  const near = n.requires.some((r) => {
    const p = SKILL_MAP[r];
    return p && (rankOf(s, r) > 0 || prereqsMet(s, p)) && (!p.revealKey || s.revealed[p.revealKey]);
  });
  return near ? 'unknown' : 'hidden';
}

// ───────────────────────── costs ─────────────────────────

export interface Cost {
  energy: number;
  insight: number;
  shapes: Partial<ShapeCounts>;
}

/** Cost of the NEXT rank. */
export function skillCost(s: GameState, n: SkillNode): Cost {
  const r = rankOf(s, n.id);
  const disc = Math.max(RULES.floors.skillCostMultiplier, 1 - mods(s).skillCost);
  const curve = (c?: [number, number]) => (c ? c[0] * Math.pow(c[1], r) : 0);
  const shapes: Partial<ShapeCounts> = {};
  for (const [k, c] of Object.entries(n.cost.shapes ?? {}) as [ShapeId, [number, number]][]) {
    shapes[k] = Math.ceil(curve(c));
  }
  return {
    energy: Math.round(curve(n.cost.energy) * disc),
    insight: Math.ceil(curve(n.cost.insight) * disc),
    shapes,
  };
}

export function canAffordSkill(s: GameState, n: SkillNode): boolean {
  const c = skillCost(s, n);
  if (s.energy < c.energy || s.insight < c.insight) return false;
  return (Object.entries(c.shapes) as [ShapeId, number][]).every(([k, v]) => s.shapes[k] >= v);
}

/** Seconds to prove the NEXT rank (see economy.json `research`). */
export function researchTime(s: GameState, n: SkillNode): number {
  const R = RULES.research;
  const base = n.time ?? R.baseSeconds + R.perRing * (n.ring - 1);
  return Math.min(R.maxSeconds, base * Math.pow(R.rankGrowth, rankOf(s, n.id)));
}

/** Only one rank can be proven at a time. */
export const isResearching = (s: GameState) => s.research !== null;

export function canBuySkill(s: GameState, n: SkillNode): boolean {
  return !isResearching(s) && visibility(s, n) === 'open' && !isMaxed(s, n) && canAffordSkill(s, n);
}

export function anySkillAffordable(s: GameState): boolean {
  return SKILLS.some((n) => canBuySkill(s, n));
}

// ───────────────────────── descriptions ─────────────────────────

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

function targetName(t: ProdTarget): string {
  if (t === 'all') return 'All shapes';
  if (t === 'plane') return 'Flat shapes';
  if ((GROUPS as readonly string[]).includes(t)) return GROUP_NAMES[t as ShapeGroup];
  return SHAPES[t as ShapeId].plural;
}

/** Human-readable effect at a given number of ranks (pass the state to name discovered shapes). */
export function describeEffect(e: Effect, ranks: number, s?: GameState): string {
  switch (e.kind) {
    case 'prod':
      return `${targetName(e.target)} +${pct(e.pct * ranks)} Energy`;
    case 'synergy':
      return `+${pct(e.pct * ranks)} ${e.target === 'solid' ? 'Solid' : 'all'} output per ${
        e.target === 'solid' ? 'solid' : 'shape'
      } type owned`;
    case 'buildSpeed':
      return `Build speed +${pct(e.pct * ranks)}`;
    case 'slots':
      return `+${e.n * ranks} build slot${e.n * ranks === 1 ? '' : 's'}`;
    case 'sparkDots':
      return `Spark creates +${e.n * ranks} Dot${e.n * ranks === 1 ? '' : 's'}`;
    case 'sparkEnergy':
      return `Spark releases +${pct(e.pct * ranks)} of income`;
    case 'pulse':
      return `Pulse +${pct(e.pct * ranks)} Dots`;
    case 'tap':
      return `Tapping shapes +${pct(e.pct * ranks)} Energy`;
    case 'sell':
      return `Dissolving yields +${pct(e.pct * ranks)} Insight`;
    case 'insightRate':
      return `+${(e.n * ranks * 60).toFixed(1)} Insight per minute`;
    case 'energyCost':
      return `${e.target === 'plane' ? 'Flat shape' : 'All build'} Energy costs −${pct(e.pct * ranks)}`;
    case 'skillCost':
      return `Lattice costs −${pct(e.pct * ranks)}`;
    case 'unlock':
      return e.feature === 'quests' ? 'Opens the Quests board: problems to solve for rewards' : 'Build slots can repeat their last build (⟲)';
    case 'discover':
      return s && isKnown(s, e.shape) ? `Discovered: ${SHAPES[e.shape].name}` : 'Reveals an unknown form';
  }
}
