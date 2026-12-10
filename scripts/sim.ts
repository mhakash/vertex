/**
 * Balance simulator — a bot plays the real game logic headlessly.
 *
 *   npm run sim                 # default: up to 4h game time
 *   npm run sim -- --hours 6 --verbose
 *
 * The bot approximates an attentive active player:
 *  - clicks the spark (fast early, slower later)
 *  - plans builds toward the next undiscovered shape (recursively fills ingredients)
 *  - before Automaton it can only start a build every ~1s (human pace)
 *  - buys Theorems when affordable, sells surplus shapes for Insight when a Theorem is pending
 *  - buys Pulse / Tempo when they cost less than ~30–40s of production
 *
 * Output: time of first build of each shape + periodic snapshots + scarcity metrics.
 */
import { BUILDABLE, SHAPES, SHAPE_IDS, type ShapeId } from '../src/data/shapes';
import { THEOREMS } from '../src/data/theorems';
import * as eco from '../src/core/economy';
import { Game } from '../src/core/game';
import { createInitialState } from '../src/core/state';
import { fmt, fmtTime } from '../src/core/format';

const args = process.argv.slice(2);
const HOURS = Number(args[args.indexOf('--hours') + 1]) || 4;
const VERBOSE = args.includes('--verbose');
const DT = 0.1;

const game = new Game(createInitialState());
const s = game.state;

const firstBuilt: Partial<Record<ShapeId, number>> = {};
const theoremAt: Record<string, number> = {};
let clickAcc = 0;
let actionCd = 0;
let sellCd = 0;
let t = 0;
// scarcity metrics
let slotIdleEnergy = 0;
let slotIdleShapes = 0;
let slotSamples = 0;
let bankedSum = 0;
let bankedSamples = 0;

game.events.on('buildComplete', (e) => {
  if (firstBuilt[e.shape] === undefined) firstBuilt[e.shape] = t;
});
game.events.on('theorem', (e) => (theoremAt[e.id] = t));

function inProgress(id: ShapeId): number {
  return s.slots.filter((sl) => sl.job?.shape === id).length;
}

/** Shape the bot is currently working toward. */
function goal(): ShapeId | null {
  for (const id of BUILDABLE) if (s.revealed[id] && s.stats.built[id] < 1) return id;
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
    const rem = n - use;
    if (rem > 0 && id !== 'dot') for (const [k, c] of eco.recipeEntries(id)) req(k, c * rem);
  };
  for (const [k, c] of eco.recipeEntries(target)) req(k, c);
  return need;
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

function botStep() {
  const automated = eco.has(s, 'automaton');
  const minutes = t / 60;

  // Clicking: an active player clicks a lot at first, less later.
  clickAcc += DT * (minutes < 5 ? 3 : minutes < 20 ? 1 : 0.3);
  while (clickAcc >= 1) {
    game.spark();
    clickAcc--;
  }

  // Theorems (cheapest first)
  const pending = THEOREMS.filter((th) => !eco.has(s, th.id) && th.reveal(s) && s.revealed.theorems).sort(
    (a, b) => a.cost - b.cost,
  );
  for (const th of pending) if (s.insight >= th.cost) game.buyTheorem(th.id);

  // Generators: buy when cheap relative to income
  const eps = eco.energyPerSecond(s);
  // Pulse only when Dots are actually running short.
  if (s.revealed.pulse && s.shapes.dot < 60 && eco.pulseCost(s) <= Math.max(eps * 30, s.energy * 0.25)) game.buyPulse();
  if (s.revealed.tempo && eco.tempoCost(s) <= Math.max(eps * 40, s.energy * 0.2)) game.buyTempo();

  // Selling for the next theorem: sell 1 surplus unit every 2s
  sellCd -= DT;
  const next = THEOREMS.filter((th) => !eco.has(s, th.id) && th.reveal(s)).sort((a, b) => a.cost - b.cost)[0];
  const g = goal();
  if (next && s.revealed.sell && s.insight < next.cost && sellCd <= 0) {
    const mark = earmarked(g);
    const candidates = BUILDABLE.filter((id) => SHAPES[id].sellValue > 0 && s.shapes[id] - mark[id] >= 1);
    // Only sell if the surplus can actually reach the next theorem now.
    const surplusValue = candidates.reduce((a, id) => a + Math.floor(s.shapes[id] - mark[id]) * SHAPES[id].sellValue, 0);
    if (s.insight + surplusValue < next.cost) candidates.length = 0;
    candidates.sort((a, b) => s.shapes[b] * SHAPES[b].sellValue - s.shapes[a] * SHAPES[a].sellValue);
    if (candidates[0]) {
      game.sell(candidates[0], 1);
      sellCd = 0.5;
    }
  }

  // Constructor
  actionCd -= DT;
  const target = g ?? 'line';
  let idleE = 0;
  let idleS = 0;
  for (let i = 0; i < s.slots.length; i++) {
    if (s.slots[i].job) continue;
    if (!automated && actionCd > 0) {
      idleS++;
      continue;
    }
    const r = pick(target);
    if (r !== 'energy' && r !== 'shapes') {
      game.startBuild(r, i, true);
      actionCd = 1;
      continue;
    }
    // Blocked on the goal → invest in production if it pays back within ~5 min
    // (only using shapes not earmarked for the goal).
    const mark = earmarked(g);
    const options = BUILDABLE.filter(
      (id) =>
        s.revealed[id] &&
        eco.canAfford(s, id) &&
        eco.recipeEntries(id).every(([k, n]) => s.shapes[k] - mark[k] >= n) &&
        investValue(id) > 1 / 300,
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
    } thm ${s.theorems.length} | ${owned}`,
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
  if (s.stats.built.sphere >= 1) {
    snapshot();
    break;
  }
}

console.log('\n── First build of each shape ──');
let prev = 0;
for (const id of BUILDABLE) {
  const at = firstBuilt[id];
  if (at === undefined) {
    console.log(`  ${SHAPES[id].name.padEnd(13)}  —  not reached`);
    continue;
  }
  console.log(`  ${SHAPES[id].name.padEnd(13)} ${fmtTime(at).padStart(8)}   (+${fmtTime(at - prev)})`);
  prev = at;
}
console.log('\n── Theorems ──');
for (const th of THEOREMS) {
  console.log(`  ${th.name.padEnd(26)} ${theoremAt[th.id] !== undefined ? fmtTime(theoremAt[th.id]) : '—'}`);
}
console.log('\n── Scarcity ──');
console.log(`  slot-time idle waiting for Energy : ${((slotIdleEnergy / slotSamples) * 100).toFixed(1)}%`);
console.log(`  slot-time idle waiting for Shapes : ${((slotIdleShapes / slotSamples) * 100).toFixed(1)}%`);
console.log(`  avg banked Energy (seconds of income): ${fmtTime(bankedSum / Math.max(1, bankedSamples))}`);
