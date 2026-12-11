/**
 * QUESTS — loaded from `config/quests.json` (edit that file to rebalance or add quests).
 *
 * A quest is a small problem with a reward. The board (unlocked by a Lattice node) holds a few at a
 * time; new ones appear as the player grows, so quests are discovered, never listed all at once.
 * Goals either *consume* (deliver shapes, donate Energy/Insight: paid when the player claims) or
 * are *checked* (build, hold, discover, prove, reach a rate…). Rewards are resources and/or small
 * permanent boons that reuse the Lattice effect kinds.
 */
import raw from './config/quests.json';
import { arr, counts, fail, num, obj, oneOf, str } from './check';
import { SHAPE_IDS, type ShapeId } from './shapes';
import { SKILL_MAP, parseEffect, type Effect } from './skills';

export type QuestTier = 'easy' | 'hard' | 'grind';
export const QUEST_TIERS: readonly QuestTier[] = ['easy', 'hard', 'grind'];

/** One goal line. "since" kinds count from the moment the quest appeared on the board. */
export type Req =
  | { kind: 'deliver'; shape: ShapeId; n: number } // consumed on claim
  | { kind: 'energy'; n: number } // donated on claim
  | { kind: 'insight'; n: number } // donated on claim
  | { kind: 'build'; shape: ShapeId; n: number } // built since
  | { kind: 'own'; shape: ShapeId; n: number } // held at once
  | { kind: 'know'; shape: ShapeId } // discovered
  | { kind: 'rank'; node: string; n: number } // a Lattice node at this rank
  | { kind: 'ranks'; n: number } // Lattice ranks proven in total
  | { kind: 'sell'; n: number } // shapes dissolved since
  | { kind: 'sparks'; n: number } // center-point clicks since
  | { kind: 'taps'; n: number } // stage taps since
  | { kind: 'pulse'; n: number } // Pulse level
  | { kind: 'tempo'; n: number } // Tempo level
  | { kind: 'rate'; n: number } // Energy per second
  | { kind: 'slots'; n: number } // build slots
  | { kind: 'repeating'; n: number }; // slots set to repeat at once

export type ReqKind = Req['kind'];
/** Goal kinds whose amounts are taken away when the quest is claimed. */
export const CONSUMED: readonly ReqKind[] = ['deliver', 'energy', 'insight'];

export interface Reward {
  energy: number;
  insight: number;
  shapes: Partial<Record<ShapeId, number>>;
  /** Permanent boons (Lattice effect kinds), applied once the quest is solved. */
  effects: Effect[];
}

export interface QuestDef {
  id: string;
  name: string;
  flavor: string;
  tier: QuestTier;
  /** Extra conditions before it can appear (shapes it mentions must be known anyway). */
  when: {
    revealed: string[];
    built: Partial<Record<ShapeId, number>>;
    /** Quests that must be solved first. */
    after: string[];
  };
  goal: Req[];
  reward: Reward;
  /** Optional icon: a shape id or a short glyph (default: the first shape in the goal). */
  icon?: string;
}

const F = 'quests.json';
const root = obj(raw, F);

/** How many quests can be open on the board at once. */
export const QUEST_BOARD = num(root.board, `${F} board`, { min: 1, int: true });

const SHAPE_GOALS = ['deliver', 'build', 'own'] as const;
const NUMBER_GOALS = ['energy', 'insight', 'ranks', 'sell', 'sparks', 'taps', 'pulse', 'tempo', 'rate', 'slots', 'repeating'] as const;
const GOAL_KEYS = [...SHAPE_GOALS, ...NUMBER_GOALS, 'know', 'rank'] as const;
// Discovery belongs to the Lattice, and the board itself is its unlock: a quest can't hand out either.
const REWARD_EFFECTS_BANNED: readonly Effect['kind'][] = ['discover', 'unlock'];

function parseGoal(v: unknown, w: string): Req[] {
  const g = obj(v, w);
  const out: Req[] = [];
  for (const [k, x] of Object.entries(g)) {
    const key = oneOf(k, GOAL_KEYS, w);
    const wk = `${w}.${key}`;
    if ((SHAPE_GOALS as readonly string[]).includes(key)) {
      for (const [shape, n] of Object.entries(counts(x, SHAPE_IDS, wk)) as [ShapeId, number][]) {
        out.push({ kind: key as (typeof SHAPE_GOALS)[number], shape, n });
      }
    } else if (key === 'know') {
      for (const [j, shape] of arr(x, wk).entries()) out.push({ kind: 'know', shape: oneOf(shape, SHAPE_IDS, `${wk}[${j}]`) });
    } else if (key === 'rank') {
      for (const [node, n] of Object.entries(obj(x, wk))) {
        if (!SKILL_MAP[node]) fail(wk, `unknown Lattice node "${node}"`);
        out.push({ kind: 'rank', node, n: num(n, `${wk}.${node}`, { min: 1, int: true }) });
      }
    } else {
      out.push({ kind: key as (typeof NUMBER_GOALS)[number], n: num(x, wk, { min: 1 }) });
    }
  }
  if (!out.length) fail(w, 'a quest needs at least one goal');
  return out;
}

function parseReward(v: unknown, w: string): Reward {
  const r = obj(v, w);
  const effects = arr(r.effects ?? [], `${w}.effects`).map((e, j) => parseEffect(e, `${w}.effects[${j}]`));
  for (const [j, e] of effects.entries()) {
    if (REWARD_EFFECTS_BANNED.includes(e.kind)) fail(`${w}.effects[${j}]`, `"${e.kind}" can't be a quest reward`);
  }
  return {
    energy: r.energy === undefined ? 0 : num(r.energy, `${w}.energy`, { min: 0 }),
    insight: r.insight === undefined ? 0 : num(r.insight, `${w}.insight`, { min: 0 }),
    shapes: counts(r.shapes ?? {}, SHAPE_IDS, `${w}.shapes`),
    effects,
  };
}

function parseQuest(v: unknown, i: number): QuestDef {
  const d = obj(v, `${F} quests[${i}]`);
  const id = str(d.id, `${F} quests[${i}].id`);
  const w = `${F} quest "${id}"`;
  const when = obj(d.when ?? {}, `${w}.when`);
  for (const k of Object.keys(when)) oneOf(k, ['revealed', 'built', 'after'] as const, `${w}.when`);
  const q: QuestDef = {
    id,
    name: str(d.name, `${w}.name`),
    flavor: str(d.flavor, `${w}.flavor`),
    tier: oneOf(d.tier, QUEST_TIERS, `${w}.tier`),
    when: {
      revealed: arr(when.revealed ?? [], `${w}.when.revealed`).map((k, j) => str(k, `${w}.when.revealed[${j}]`)),
      built: counts(when.built ?? {}, SHAPE_IDS, `${w}.when.built`),
      after: arr(when.after ?? [], `${w}.when.after`).map((k, j) => str(k, `${w}.when.after[${j}]`)),
    },
    goal: parseGoal(d.goal, `${w}.goal`),
    reward: parseReward(d.reward, `${w}.reward`),
  };
  if (d.icon !== undefined) q.icon = str(d.icon, `${w}.icon`);
  return q;
}

export const QUESTS: QuestDef[] = arr(root.quests, `${F} quests`).map(parseQuest);

export const QUEST_MAP: Record<string, QuestDef> = {};
for (const q of QUESTS) {
  if (QUEST_MAP[q.id]) fail(`${F} quest "${q.id}"`, 'duplicate id');
  QUEST_MAP[q.id] = q;
}
for (const q of QUESTS) {
  for (const a of q.when.after) if (!QUEST_MAP[a]) fail(`${F} quest "${q.id}".when.after`, `unknown quest "${a}"`);
}
