/**
 * Balance simulator — a bot plays the real game logic headlessly.
 *
 *   npm run sim                 # default: up to 16h game time (stops at the Hypersphere)
 *   npm run sim -- --hours 6 --verbose
 *
 * The bot approximates an attentive active player:
 *  - clicks the spark (fast early, slower later)
 *  - plans builds toward the next sensed shape (recursively fills ingredients); if that shape
 *    is still unknown, its Lattice discovery node comes first
 *  - before Automaton it can only start a build every ~1s (human pace)
 *  - buys Lattice nodes when affordable (never spending shapes it needs for its goal)
 *  - sells surplus shapes for Insight when a Lattice node is only blocked by Insight
 *  - buys Pulse / Tempo when they cost less than ~30–40s of production
 *  - plays quests: claims them when done (never with goal shapes), builds toward deliveries,
 *    and taps / sells / buys Pulse / sets repeat when a quest on the board asks for it
 *
 * Output: time of first build of each shape + periodic snapshots + scarcity metrics.
 */
import { BUILDABLE, SHAPES, SHAPE_IDS, type ShapeId } from '../src/data/shapes';
import { DISCOVERED_BY, SKILLS, SKILL_MAP, type SkillNode } from '../src/data/skills';
import * as sk from '../src/core/skills';
import { REVEALS } from '../src/data/reveals';
import * as eco from '../src/core/economy';
import { Game } from '../src/core/game';
import { createInitialState } from '../src/core/state';
import { fmt, fmtTime } from '../src/core/format';
import { QUESTS, QUEST_MAP } from '../src/data/quests';
import * as qs from '../src/core/quests';

const args = process.argv.slice(2);
const HOURS = Number(args[args.indexOf('--hours') + 1]) || 16;
const VERBOSE = args.includes('--verbose');
const DT = 0.1;

const game = new Game(createInitialState());
const s = game.state;

const firstBuilt: Partial<Record<ShapeId, number>> = {};
const skillAt: Record<string, number> = {};
let skillCd = 0;
let skillTarget: SkillNode | null = null;
let buildToggle = 0;
let clickAcc = 0;
let actionCd = 0;
let sellCd = 0;
let t = 0;
// scarcity metrics
let slotIdleEnergy = 0;
let slotIdleShapes = 0;
let slotSamples = 0;
let researchBusy = 0;
let researchSamples = 0;
let bankedSum = 0;
let bankedSamples = 0;

game.events.on('buildComplete', (e) => {
  if (firstBuilt[e.shape] === undefined) firstBuilt[e.shape] = t;
});
const sensedAt: Record<string, number> = {};
game.events.on('reveal', (e) => {
  sensedAt[e.key] = t;
});
const questAt: Record<string, number> = {};
game.events.on('questNew', (e) => (questAt[e.id] = t));
let tapAcc = 0;
let questCd = 0;
const maxedAt: Record<string, number> = {};
game.events.on('skill', (e) => {
  if (skillAt[e.id] === undefined) skillAt[e.id] = t;
  const n = SKILL_MAP[e.id];
  if (n.maxRank > 1 && e.rank >= n.maxRank) maxedAt[e.id] = t;
});

function inProgress(id: ShapeId): number {
  return s.slots.filter((sl) => sl.job?.shape === id).length;
}

/** Shape the bot is currently working toward. */
function goal(): ShapeId | null {
  for (const id of BUILDABLE) if (s.revealed[id] && s.stats.built[id] < 1) return id;
  return null;
}

/**
 * With no sensed goal, explore: build what the next reveal asks for
 * (e.g. the Square is sensed only after 6 Triangles have been made).
 */
function explore(): ShapeId | null {
  for (const r of REVEALS) {
    if (s.revealed[r.key] || !r.built) continue;
    for (const [id, n] of Object.entries(r.built) as [ShapeId, number][]) {
      if (id !== 'dot' && s.stats.built[id] < n && sk.isKnown(s, id)) return id;
    }
  }
  return null;
}

/** Current holdings earmarked for building `target` (recursively). */
function earmarked(target: ShapeId | null): Record<ShapeId, number> {
  const need = Object.fromEntries(SHAPE_IDS.map((id) => [id, 0])) as Record<ShapeId, number>;
  if (!target) return need;
  const have = Object.fromEntries(SHAPE_IDS.map((id) => [id, s.shapes[id] + inProgress(id)])) as Record<ShapeId, number>;
  const req = (id: ShapeId, n: number) => {
    const use = Math.min(have[id], n);
    have[id] -= use;
    need[id] += use;
    // Only the goal's direct ingredients are reserved; deeper tiers stay free to invest.
  };
  // An unknown goal must be discovered first: reserve the discovery node's shapes instead.
  const disc = discoveryNode(target);
  const reserve = disc ? (Object.entries(sk.skillCost(s, disc).shapes) as [ShapeId, number][]) : eco.recipeEntries(target);
  for (const [k, c] of reserve) req(k, c);
  return need;
}

/** The Lattice node that would discover `id`, if it's still unknown. */
function discoveryNode(id: ShapeId): SkillNode | null {
  const node = DISCOVERED_BY[id];
  return node && !sk.isKnown(s, id) ? SKILL_MAP[node] : null;
}

/** Net Energy/s gained per Energy spent if we build `id` now (consumes ingredients). */
function investValue(id: ShapeId): number {
  const gain = eco.unitProduction(s, id) - eco.recipeEntries(id).reduce((a, [k, n]) => a + eco.unitProduction(s, k) * n, 0);
  return gain / eco.energyCost(s, id);
}

/**
 * Find something useful to build for `id`. Returns the shape to build now,
 * or a reason we're blocked.
 */
function pick(id: ShapeId, depth = 0): ShapeId | 'energy' | 'shapes' {
  if (depth > 12) return 'shapes';
  if (eco.canAfford(s, id)) return id;
  let blockedBy: 'energy' | 'shapes' = 'energy';
  for (const [k, n] of eco.recipeEntries(id)) {
    if (s.shapes[k] + inProgress(k) >= n) continue;
    if (k === 'dot') {
      blockedBy = 'shapes';
      continue;
    }
    const r = pick(k, depth + 1);
    if (r !== 'energy' && r !== 'shapes') return r;
    if (r === 'shapes') blockedBy = 'shapes';
  }
  // all ingredients ready (or in progress) → waiting on energy
  const ready = eco.recipeEntries(id).every(([k, n]) => s.shapes[k] >= n);
  return ready ? 'energy' : blockedBy;
}

/** Shapes the board's open quests still want (deliveries, holdings, builds). */
function questNeeds(): ShapeId[] {
  const out: ShapeId[] = [];
  for (const id of Object.keys(s.quests.active)) {
    for (const p of qs.progress(s, id)) {
      const r = p.req;
      if (!p.met && (r.kind === 'deliver' || r.kind === 'own' || r.kind === 'build') && r.shape !== 'dot' && sk.isKnown(s, r.shape)) out.push(r.shape);
    }
  }
  return out;
}

const boardWants = (kind: string) => Object.keys(s.quests.active).some((id) => qs.progress(s, id).some((p) => !p.met && p.req.kind === kind));

function questStep() {
  questCd -= DT;
  if (questCd > 0) return;
  questCd = 0.5;
  const mark = earmarked(goal());
  for (const id of Object.keys(s.quests.active)) {
    if (!qs.isComplete(s, id)) continue;
    // Never hand over shapes the current goal needs.
    const ok = QUEST_MAP[id].goal.every((r) => r.kind !== 'deliver' || s.shapes[r.shape] - mark[r.shape] >= r.n);
    if (ok) game.claimQuest(id);
  }
  for (const id of Object.keys(s.quests.active)) {
    for (const p of qs.progress(s, id)) {
      if (p.met) continue;
      if (p.req.kind === 'pulse') game.buyPulse();
      if (p.req.kind === 'repeating') s.slots.slice(0, p.need).forEach((sl, i) => !sl.repeat && game.toggleRepeat(i));
    }
  }
  // Repeat was only for the quest: the bot plans every build itself.
  const repeatQuest = Object.keys(s.quests.active).some((id) => QUEST_MAP[id].goal.some((r) => r.kind === 'repeating'));
  if (!repeatQuest) s.slots.forEach((sl) => (sl.repeat = false));
  if (boardWants('sell') && s.revealed.sell) {
    const free = BUILDABLE.filter((id) => SHAPES[id].sellValue > 0 && s.shapes[id] - mark[id] >= 2).sort((a, b) => SHAPES[a].sellValue - SHAPES[b].sellValue);
    if (free[0]) game.sell(free[0], 1);
  }
}

function botStep() {
  const automated = eco.canRepeat(s);
  const minutes = t / 60;

  // Clicking: an active player clicks a lot at first, less later.
  clickAcc += DT * (minutes < 5 ? 3 : minutes < 20 ? 1 : 0.3);
  while (clickAcc >= 1) {
    game.spark();
    clickAcc--;
  }

  // Lattice target: the cheapest open node (by Energy) — the bot will build shapes for it.
  skillTarget = null;
  {
    const eps1 = eco.energyPerSecond(s);
    const open = SKILLS.filter((n) => sk.visibility(s, n) === 'open' && !sk.isMaxed(s, n))
      .map((n) => ({ n, c: sk.skillCost(s, n) }))
      .filter(({ c }) => c.energy <= Math.max(eps1 * 90, s.energy) && c.insight <= s.insight + 50)
      .sort((a, b) => a.c.energy - b.c.energy);
    skillTarget = open[0]?.n ?? null;
    // Discovering the next shape beats any other node.
    const g = goal();
    const disc = g && discoveryNode(g);
    if (disc && sk.visibility(s, disc) === 'open') skillTarget = disc;
    if (skillTarget && sk.canBuySkill(s, skillTarget)) game.buySkill(skillTarget.id);
  }

  // Lattice: buy the cheapest affordable rank that doesn't eat goal shapes or starve builds
  const g0 = goal();
  skillCd -= DT;
  if (skillCd <= 0 && s.revealed.lattice) {
    skillCd = 0.5;
    const mark = earmarked(g0);
    const eps0 = eco.energyPerSecond(s);
    const ok = (n: SkillNode) => {
      if (!sk.canBuySkill(s, n)) return false;
      const c = sk.skillCost(s, n);
      if (c.energy > Math.max(eps0 * 60, s.energy * 0.6)) return false;
      return (Object.entries(c.shapes) as [ShapeId, number][]).every(([k, v]) => s.shapes[k] - mark[k] >= v);
    };
    const buyable = SKILLS.filter(ok).sort((a, b) => sk.skillCost(s, a).energy - sk.skillCost(s, b).energy);
    if (buyable[0]) game.buySkill(buyable[0].id);
  }

  questStep();
  // Tapping shapes on the stage: only when a quest asks (about one tap a second).
  if (boardWants('taps')) {
    tapAcc += DT;
    if (tapAcc >= 1) {
      tapAcc = 0;
      game.tap('line');
    }
  }

  // Generators: buy when cheap relative to income
  const eps = eco.energyPerSecond(s);
  // Pulse only when Dots are actually running short.
  if (s.revealed.pulse && s.shapes.dot < 60 && eco.pulseCost(s) <= Math.max(eps * 30, s.energy * 0.25)) game.buyPulse();
  if (s.revealed.tempo && eco.tempoCost(s) <= Math.max(eps * 40, s.energy * 0.2)) game.buyTempo();

  // Selling: if an open Lattice node is blocked only by Insight, sell surplus shapes
  sellCd -= DT;
  const g = goal();
  const insightTargets = SKILLS.filter((n) => sk.visibility(s, n) === 'open' && !sk.isMaxed(s, n))
    .map((n) => ({ n, c: sk.skillCost(s, n) }))
    .filter(({ c }) => c.insight > s.insight && s.energy >= c.energy)
    .sort((a, b) => a.c.insight - b.c.insight);
  const next = insightTargets[0];
  if (next && s.revealed.sell && sellCd <= 0) {
    const mark = earmarked(g);
    const candidates = BUILDABLE.filter((id) => SHAPES[id].sellValue > 0 && s.shapes[id] - mark[id] >= 1);
    const surplusValue = candidates.reduce((a, id) => a + Math.floor(s.shapes[id] - mark[id]) * eco.sellValue(s, id), 0);
    if (s.insight + surplusValue >= next.c.insight) {
      candidates.sort((a, b) => s.shapes[b] * SHAPES[b].sellValue - s.shapes[a] * SHAPES[a].sellValue);
      game.sell(candidates[0], 1);
      sellCd = 0.5;
    }
  }

  // Constructor
  actionCd -= DT;
  const target = g ?? explore() ?? 'line';
  let idleE = 0;
  let idleS = 0;
  for (let i = 0; i < s.slots.length; i++) {
    if (s.slots[i].job) continue;
    if (!automated && actionCd > 0) {
      idleS++;
      continue;
    }
    // Alternate: every other build serves the Lattice target's shape needs.
    let r: ReturnType<typeof pick> = 'shapes';
    if (skillTarget && buildToggle++ % 2 === 0) {
      const need = sk.skillCost(s, skillTarget).shapes;
      for (const [k, v] of Object.entries(need) as [ShapeId, number][]) {
        if (k !== 'dot' && s.shapes[k] + inProgress(k) < v) {
          const rr = pick(k);
          if (rr !== 'energy' && rr !== 'shapes') {
            r = rr;
            break;
          }
        }
      }
    }
    // Every third build serves an open quest.
    if (r === 'shapes' && buildToggle % 3 === 0) {
      for (const k of questNeeds()) {
        const rr = pick(k);
        if (rr !== 'energy' && rr !== 'shapes') {
          r = rr;
          break;
        }
      }
    }
    if (r === 'shapes') r = pick(target);
    if (r !== 'energy' && r !== 'shapes') {
      game.startBuild(r, i, true);
      actionCd = 1;
      continue;
    }
    // Blocked on the goal → invest in production if it pays back within ~10 min
    // (only using shapes not earmarked for the goal).
    const mark = earmarked(g);
    const options = BUILDABLE.filter(
      (id) =>
        s.revealed[id] &&
        eco.canAfford(s, id) &&
        eco.recipeEntries(id).every(([k, n]) => s.shapes[k] - mark[k] >= n) &&
        investValue(id) > 1 / 600,
    ).sort((a, b) => investValue(b) - investValue(a));
    if (options[0]) {
      game.startBuild(options[0], i, true);
      actionCd = 1;
      continue;
    }
    if (r === 'energy') idleE++;
    else idleS++;
  }
  slotIdleEnergy += idleE;
  slotIdleShapes += idleS;
  slotSamples += s.slots.length;
  researchBusy += s.research ? 1 : 0;
  researchSamples++;
  if (eps > 0) {
    bankedSum += Math.min(s.energy / eps, 3600);
    bankedSamples++;
  }
}

function snapshot() {
  const eps = eco.energyPerSecond(s);
  const owned = SHAPE_IDS.filter((id) => s.shapes[id] >= 1)
    .map((id) => `${id.slice(0, 4)}:${Math.floor(s.shapes[id])}`)
    .join(' ');
  console.log(
    `${fmtTime(t).padStart(8)} | E ${fmt(s.energy).padStart(7)} (+${fmt(eps).padStart(6)}/s, bank ${fmtTime(
      eps ? s.energy / eps : 0,
    ).padStart(6)}) | ◇ ${fmt(s.insight).padStart(5)} | slots ${s.slots.length} pulse ${s.pulseLevel} tempo ${
      s.tempoLevel
    } ranks ${s.stats.skillsBought} | ${owned}`,
  );
}

const END = HOURS * 3600;
let nextSnap = 0;
const SNAP = VERBOSE ? 120 : 600;
while (t < END) {
  botStep();
  game.update(DT);
  t += DT;
  if (t >= nextSnap) {
    snapshot();
    nextSnap += SNAP;
  }
  if (s.stats.built.hypersphere >= 1) {
    snapshot();
    break;
  }
}

console.log('\n── Shapes: sensed → discovered (Lattice) → first built ──');
let prev = 0;
const col = (v: number | undefined) => (v === undefined ? '—' : fmtTime(v)).padStart(9);
for (const id of BUILDABLE) {
  const node = DISCOVERED_BY[id];
  const at = firstBuilt[id];
  const line = `  ${SHAPES[id].name.padEnd(22)} ${col(sensedAt[id])} ${node ? col(skillAt[node]) : '        ·'} ${col(at)}`;
  if (at === undefined) {
    console.log(`${line}   not reached`);
    continue;
  }
  console.log(`${line}   (+${fmtTime(at - prev)})`);
  prev = at;
}
console.log('\n── Quests (appeared → solved) ──');
for (const q of QUESTS) {
  const done = s.quests.done[q.id];
  const at = questAt[q.id];
  const tail = done !== undefined ? `${fmtTime(done).padStart(9)}  (open ${fmtTime(done - (at ?? done))})` : at !== undefined ? '     open' : '        —';
  console.log(`  ${q.tier.padEnd(5)} ${q.name.padEnd(28)} ${(at === undefined ? '—' : fmtTime(at)).padStart(9)} ${tail}`);
}
console.log(`  solved ${Object.keys(s.quests.done).length}/${QUESTS.length}`);
console.log('\n── Lattice (first rank → maxed) ──');
const bought = SKILLS.filter((n) => skillAt[n.id] !== undefined).sort((a, b) => skillAt[a.id] - skillAt[b.id]);
for (const n of bought) {
  const r = s.skills[n.id] ?? 0;
  const mx = maxedAt[n.id] === undefined ? '' : `  maxed ${fmtTime(maxedAt[n.id])}`;
  console.log(`  ${fmtTime(skillAt[n.id]).padStart(8)}  ${n.name.padEnd(26)} rank ${r}${n.maxRank ? '/' + n.maxRank : ''}${mx}`);
}
console.log(`  never: ${SKILLS.filter((n) => skillAt[n.id] === undefined).map((n) => n.name).join(', ') || '—'}`);
console.log(`  total ranks bought: ${s.stats.skillsBought}`);
console.log('\n── Scarcity ──');
console.log(`  slot-time idle waiting for Energy : ${((slotIdleEnergy / slotSamples) * 100).toFixed(1)}%`);
console.log(`  slot-time idle waiting for Shapes : ${((slotIdleShapes / slotSamples) * 100).toFixed(1)}%`);
console.log(`  Lattice research busy              : ${((researchBusy / researchSamples) * 100).toFixed(1)}% of the time`);
console.log(`  avg banked Energy (seconds of income): ${fmtTime(bankedSum / Math.max(1, bankedSamples))}`);
