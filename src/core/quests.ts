/**
 * Pure quest logic: when a quest may appear, how far along it is, and its text.
 * Mutations (filling the board, claiming) live in `Game`.
 */
import { CONSUMED, QUESTS, QUEST_MAP, type QuestDef, type Req, type Reward } from '../data/quests';
import { GROUP_NAMES, SHAPES, type ShapeGroup, type ShapeId } from '../data/shapes';
import { SKILL_MAP, type Effect } from '../data/skills';
import * as eco from './economy';
import { describeEffect, isKnown, mods, rankOf, visibility } from './skills';
import { fmt, fmtInt } from './format';
import type { GameState } from './state';

export const questsOpen = (s: GameState): boolean => mods(s).quests;

const totalSold = (s: GameState) => Object.values(s.stats.sold).reduce((a, n) => a + n, 0);

/** Counter keys for "since" goals (stored when the quest appears). */
function baseKey(r: Req): string | null {
  switch (r.kind) {
    case 'build':
      return `built:${r.shape}`;
    case 'sell':
    case 'sparks':
    case 'taps':
      return r.kind;
    default:
      return null;
  }
}

function counter(s: GameState, key: string): number {
  if (key.startsWith('built:')) return s.stats.built[key.slice(6) as ShapeId];
  if (key === 'sell') return totalSold(s);
  if (key === 'sparks') return s.stats.clicks;
  return s.stats.taps;
}

/** Snapshot of the counters a quest's "since" goals need. */
export function baseFor(s: GameState, q: QuestDef): Record<string, number> {
  const base: Record<string, number> = {};
  for (const r of q.goal) {
    const k = baseKey(r);
    if (k) base[k] = counter(s, k);
  }
  return base;
}

/**
 * Shapes a quest names: it can't appear until they're all known, so quests never spoil a form.
 * A `know` goal is the exception: its shape only has to be sensed (it shows as "an unknown form").
 */
const mentionCache = new Map<string, ShapeId[]>();
function mentions(q: QuestDef): ShapeId[] {
  let m = mentionCache.get(q.id);
  if (m) return m;
  const set = new Set<ShapeId>();
  for (const r of q.goal) if ('shape' in r && r.kind !== 'know') set.add(r.shape);
  for (const k of Object.keys(q.reward.shapes)) set.add(k as ShapeId);
  for (const e of q.reward.effects) if (e.kind === 'prod' && e.target in SHAPES) set.add(e.target as ShapeId);
  if (q.icon && q.icon in SHAPES) set.add(q.icon as ShapeId);
  m = [...set];
  mentionCache.set(q.id, m);
  return m;
}

/** A goal only makes sense once the feature it talks about has been revealed. */
function goalVisible(s: GameState, r: Req): boolean {
  switch (r.kind) {
    case 'know':
      return !!s.revealed[r.shape];
    case 'rank':
      return visibility(s, SKILL_MAP[r.node]) === 'open';
    case 'pulse':
    case 'tempo':
      return !!s.revealed[r.kind];
    case 'sell':
    case 'insight':
      return !!s.revealed.sell;
    case 'repeating':
      return eco.canRepeat(s);
    default:
      return true;
  }
}

/** Can this quest join the board now? */
export function eligible(s: GameState, q: QuestDef): boolean {
  const qs = s.quests;
  if (qs.done[q.id] !== undefined || qs.active[q.id]) return false;
  if (!q.when.after.every((a) => qs.done[a] !== undefined)) return false;
  if (!q.when.revealed.every((k) => s.revealed[k])) return false;
  if (!(Object.entries(q.when.built) as [ShapeId, number][]).every(([id, n]) => s.stats.built[id] >= n)) return false;
  if (q.reward.insight > 0 && !s.revealed.sell) return false; // Insight isn't on screen yet
  if (!mentions(q).every((id) => isKnown(s, id))) return false;
  return q.goal.every((r) => goalVisible(s, r));
}

/** Quests that would join the board if there were room, in board order. */
export const waiting = (s: GameState): QuestDef[] => QUESTS.filter((q) => eligible(s, q));

export interface GoalProgress {
  req: Req;
  have: number;
  need: number;
  met: boolean;
}

function goalHave(s: GameState, r: Req, base: Record<string, number>): number {
  switch (r.kind) {
    case 'deliver':
    case 'own':
      return Math.floor(s.shapes[r.shape]);
    case 'energy':
      return s.energy;
    case 'insight':
      return s.insight;
    case 'build':
    case 'sell':
    case 'sparks':
    case 'taps': {
      const k = baseKey(r)!;
      return Math.floor(counter(s, k) - (base[k] ?? 0));
    }
    case 'know':
      return isKnown(s, r.shape) ? 1 : 0;
    case 'rank':
      return rankOf(s, r.node);
    case 'ranks':
      return s.stats.skillsBought;
    case 'pulse':
      return s.pulseLevel;
    case 'tempo':
      return s.tempoLevel;
    case 'rate':
      return eco.energyPerSecond(s);
    case 'slots':
      return s.slots.length;
    case 'repeating':
      return eco.canRepeat(s) ? s.slots.filter((sl) => sl.repeat).length : 0;
  }
}

export function progress(s: GameState, id: string): GoalProgress[] {
  const base = s.quests.active[id] ?? {};
  return QUEST_MAP[id].goal.map((req) => {
    const need = req.kind === 'know' ? 1 : req.n;
    const have = goalHave(s, req, base);
    return { req, have, need, met: have >= need };
  });
}

export const isComplete = (s: GameState, id: string): boolean => progress(s, id).every((p) => p.met);

/** Does claiming take something away (shapes, Energy, Insight)? */
export const consumes = (q: QuestDef): boolean => q.goal.some((r) => CONSUMED.includes(r.kind));

// ───────────────────────── text ─────────────────────────
// Short on purpose: a card shows a label and a count ("Deliver Lines · 3/5"), not a sentence.

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

/** A goal's label; the number lives in the count beside it. */
export function describeGoal(s: GameState, r: Req): string {
  switch (r.kind) {
    case 'deliver':
      return `Deliver ${SHAPES[r.shape].plural}`;
    case 'build':
      return `Build ${SHAPES[r.shape].plural}`;
    case 'own':
      return `Hold ${SHAPES[r.shape].plural}`;
    case 'know':
      return isKnown(s, r.shape) ? `Discover the ${SHAPES[r.shape].name}` : 'Discover the unknown form';
    case 'energy':
      return 'Donate Energy';
    case 'insight':
      return 'Donate Insight';
    case 'rank':
      return SKILL_MAP[r.node].name;
    case 'ranks':
      return 'Lattice ranks';
    case 'sell':
      return 'Dissolve shapes';
    case 'sparks':
      return 'Spark the point';
    case 'taps':
      return 'Tap shapes';
    case 'pulse':
      return 'Pulse level';
    case 'tempo':
      return 'Tempo level';
    case 'rate':
      return 'Energy/s';
    case 'slots':
      return 'Build slots';
    case 'repeating':
      return 'Slots on repeat ⟲';
  }
}

/** "3/5" ("1.2K/4K" for amounts), or "" for discover goals. */
export function describeCount(p: GoalProgress): string {
  if (p.req.kind === 'know') return '';
  const f = ['energy', 'insight', 'rate'].includes(p.req.kind) ? fmt : fmtInt;
  return `${f(Math.max(0, Math.min(p.have, p.need)))}/${f(p.need)}`;
}

function shortTarget(t: string): string {
  if (t === 'all') return 'all output';
  if (t in SHAPES) return SHAPES[t as ShapeId].plural;
  return GROUP_NAMES[t as ShapeGroup] ?? t;
}

/** A boon in a few words, e.g. "+5% Triangles". */
export function shortEffect(e: Effect): string {
  switch (e.kind) {
    case 'prod':
      return `+${pct(e.pct)} ${shortTarget(e.target)}`;
    case 'buildSpeed':
      return `+${pct(e.pct)} build speed`;
    case 'skillCost':
      return `−${pct(e.pct)} Lattice costs`;
    case 'energyCost':
      return `−${pct(e.pct)} build costs`;
    case 'sparkDots':
      return `+${e.n} Dot per spark`;
    case 'sparkEnergy':
      return `+${pct(e.pct)} spark Energy`;
    case 'pulse':
      return `+${pct(e.pct)} Pulse`;
    case 'tap':
      return `+${pct(e.pct)} tap Energy`;
    case 'sell':
      return `+${pct(e.pct)} dissolve ◇`;
    case 'insightRate':
      return `+${fmt(e.n * 60)} ◇/min`;
    case 'slots':
      return `+${e.n} slot`;
    case 'synergy':
      return `+${pct(e.pct)} per type`;
    default:
      return '';
  }
}

export interface RewardChip {
  kind: 'insight' | 'energy' | 'shape' | 'boon';
  text: string;
  shape?: ShapeId;
  /** Full sentence for the tooltip. */
  title: string;
}

export function rewardChips(r: Reward, s: GameState): RewardChip[] {
  const out: RewardChip[] = [];
  if (r.insight) out.push({ kind: 'insight', text: `◇${fmt(r.insight)}`, title: `${fmt(r.insight)} Insight` });
  if (r.energy) out.push({ kind: 'energy', text: `${fmt(r.energy)} E`, title: `${fmt(r.energy)} Energy` });
  for (const [id, n] of Object.entries(r.shapes) as [ShapeId, number][]) {
    out.push({ kind: 'shape', shape: id, text: `${fmtInt(n)}`, title: `${fmtInt(n)} ${n === 1 ? SHAPES[id].name : SHAPES[id].plural}` });
  }
  for (const e of r.effects) out.push({ kind: 'boon', text: shortEffect(e), title: `Permanent: ${describeEffect(e, 1, s)}` });
  return out;
}
