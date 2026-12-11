/**
 * THE LATTICE — the skill tree, loaded from `config/skills.json` (edit that file to rebalance).
 *
 * A radial tree that grows out from the Origin. Each branch sits at an angle;
 * nodes sit on rings (distance from the center) and lanes (sideways offset).
 * Most nodes have several ranks with small, gradual effects. Costs mix
 * Energy, Insight and Shapes (shapes are consumed).
 *
 * maxRank 0 = endless (late-game sinks).
 */
import raw from './config/skills.json';
import { arr, fail, num, obj, oneOf, str } from './check';
import { GROUPS, SHAPE_IDS, type ShapeGroup, type ShapeId } from './shapes';

export type BranchId = 'origin' | 'construction' | 'plane' | 'forms' | 'solids' | 'limits' | 'insight';
const BRANCH_IDS: readonly BranchId[] = ['origin', 'construction', 'plane', 'forms', 'solids', 'limits', 'insight'];

export interface Branch {
  id: BranchId;
  name: string;
  angle: number; // degrees, 0 = right, 90 = down
  color: string;
}

export type ProdTarget = ShapeId | 'all' | ShapeGroup;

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
  | { kind: 'unlock'; feature: UnlockFeature }
  | { kind: 'discover'; shape: ShapeId }; // makes a sensed shape known (named, buildable)

/** Features a node can switch on: repeat builds (⟲), and the Quests board. */
export type UnlockFeature = 'repeat' | 'quests';
const UNLOCK_FEATURES: readonly UnlockFeature[] = ['repeat', 'quests'];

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
  /** Optional: place it at this angle instead of its branch's (it keeps the branch's colour and name). */
  angle?: number;
  requires: string[];
  maxRank: number; // 0 = endless
  /** Optional: seconds to prove rank 1 (overrides the ring-based default in economy.json `research`). */
  time?: number;
  effects: Effect[];
  cost: CostSpec;
  /** Icon: a shape id, or a short glyph. */
  icon: ShapeId | string;
  /** Hidden until this reveal key is set (keeps future shapes a surprise). */
  revealKey?: string;
}

const F = 'skills.json';
const root = obj(raw, F);

// ───────────────────────── layout ─────────────────────────

const layout = obj(root.layout, `${F} layout`);
/** Lattice view: px between rings, and px of sideways offset per lane unit. */
export const LATTICE_LAYOUT = {
  ringSpacing: num(layout.ringSpacing, `${F} layout.ringSpacing`, { min: 1 }),
  laneSpacing: num(layout.laneSpacing, `${F} layout.laneSpacing`, { min: 0 }),
};

// ───────────────────────── branches ─────────────────────────

const branchesRaw = obj(root.branches, `${F} branches`);
for (const k of Object.keys(branchesRaw)) oneOf(k, BRANCH_IDS, `${F} branches`);
export const BRANCHES = Object.fromEntries(
  BRANCH_IDS.map((id) => {
    const w = `${F} branches.${id}`;
    const b = obj(branchesRaw[id], w);
    return [id, { id, name: str(b.name, `${w}.name`), angle: num(b.angle, `${w}.angle`), color: str(b.color, `${w}.color`) }];
  }),
) as Record<BranchId, Branch>;

// ───────────────────────── nodes ─────────────────────────

const PROD_TARGETS: readonly ProdTarget[] = [...SHAPE_IDS, 'all', ...GROUPS];
const EFFECT_KINDS = [
  'prod', 'synergy', 'buildSpeed', 'slots', 'sparkDots', 'sparkEnergy', 'pulse',
  'tap', 'sell', 'insightRate', 'energyCost', 'skillCost', 'unlock', 'discover',
] as const satisfies readonly Effect['kind'][];

/** Also used for quest rewards (`config/quests.json`). */
export function parseEffect(v: unknown, w: string): Effect {
  const e = obj(v, w);
  const kind = oneOf(e.kind, EFFECT_KINDS, `${w}.kind`);
  const pct = () => num(e.pct, `${w}.pct`);
  const n = () => num(e.n, `${w}.n`);
  switch (kind) {
    case 'prod':
      return { kind, target: oneOf(e.target, PROD_TARGETS, `${w}.target`), pct: pct() };
    case 'synergy':
      return { kind, target: oneOf(e.target, ['solid', 'all'] as const, `${w}.target`), pct: pct() };
    case 'energyCost':
      return { kind, target: oneOf(e.target, ['all', 'plane'] as const, `${w}.target`), pct: pct() };
    case 'slots':
    case 'sparkDots':
    case 'insightRate':
      return { kind, n: n() };
    case 'unlock':
      return { kind, feature: oneOf(e.feature, UNLOCK_FEATURES, `${w}.feature`) };
    case 'discover':
      return { kind, shape: oneOf(e.shape, SHAPE_IDS, `${w}.shape`) };
    default:
      return { kind, pct: pct() };
  }
}

function parseCurve(v: unknown, w: string): Curve {
  const c = arr(v, w);
  if (c.length !== 2) fail(w, 'expected [base, growth]');
  return [num(c[0], `${w}[0]`, { min: 0 }), num(c[1], `${w}[1]`, { min: 0 })];
}

function parseCost(v: unknown, w: string): CostSpec {
  const c = obj(v, w);
  const out: CostSpec = {};
  if (c.energy !== undefined) out.energy = parseCurve(c.energy, `${w}.energy`);
  if (c.insight !== undefined) out.insight = parseCurve(c.insight, `${w}.insight`);
  if (c.shapes !== undefined) {
    const s = obj(c.shapes, `${w}.shapes`);
    out.shapes = {};
    for (const [k, curve] of Object.entries(s)) {
      out.shapes[oneOf(k, SHAPE_IDS, `${w}.shapes`)] = parseCurve(curve, `${w}.shapes.${k}`);
    }
  }
  return out;
}

function parseNode(v: unknown, i: number): SkillNode {
  const d = obj(v, `${F} nodes[${i}]`);
  const id = str(d.id, `${F} nodes[${i}].id`);
  const w = `${F} node "${id}"`;
  const node: SkillNode = {
    id,
    name: str(d.name, `${w}.name`),
    flavor: str(d.flavor, `${w}.flavor`),
    branch: oneOf(d.branch, BRANCH_IDS, `${w}.branch`),
    ring: num(d.ring, `${w}.ring`, { min: 1 }),
    lane: num(d.lane, `${w}.lane`),
    requires: arr(d.requires, `${w}.requires`).map((r, j) => str(r, `${w}.requires[${j}]`)),
    maxRank: num(d.maxRank, `${w}.maxRank`, { min: 0, int: true }),
    effects: arr(d.effects, `${w}.effects`).map((e, j) => parseEffect(e, `${w}.effects[${j}]`)),
    cost: parseCost(d.cost, `${w}.cost`),
    icon: str(d.icon, `${w}.icon`),
  };
  if (d.revealKey !== undefined) node.revealKey = str(d.revealKey, `${w}.revealKey`);
  if (d.time !== undefined) node.time = num(d.time, `${w}.time`, { min: 0 });
  if (d.angle !== undefined) node.angle = num(d.angle, `${w}.angle`);
  return node;
}

export const SKILLS: SkillNode[] = arr(root.nodes, `${F} nodes`).map(parseNode);

export const SKILL_MAP: Record<string, SkillNode> = {};
for (const n of SKILLS) {
  if (SKILL_MAP[n.id]) fail(`${F} node "${n.id}"`, 'duplicate id');
  SKILL_MAP[n.id] = n;
}
for (const n of SKILLS) {
  for (const r of n.requires) if (!SKILL_MAP[r]) fail(`${F} node "${n.id}".requires`, `unknown node "${r}"`);
}

/**
 * Shape → the node that discovers it. Shapes with a discovery node stay unknown
 * (a "?" in menus, not buildable) until that node is proven; others are known as soon as sensed.
 */
export const DISCOVERED_BY: Partial<Record<ShapeId, string>> = {};
for (const n of SKILLS) {
  for (const e of n.effects) {
    if (e.kind !== 'discover') continue;
    if (DISCOVERED_BY[e.shape]) fail(`${F} node "${n.id}"`, `"${e.shape}" is already discovered by "${DISCOVERED_BY[e.shape]}"`);
    if (n.maxRank !== 1) fail(`${F} node "${n.id}".maxRank`, 'discovery nodes must have maxRank 1');
    DISCOVERED_BY[e.shape] = n.id;
  }
}

/** The shape a discovery node reveals, if it is one. */
export function discoveryOf(n: SkillNode): ShapeId | null {
  const e = n.effects.find((x) => x.kind === 'discover');
  return e?.kind === 'discover' ? e.shape : null;
}

/** Outermost ring in use (the view draws guide rings up to here). */
export const MAX_RING = Math.max(...SKILLS.map((n) => n.ring));
