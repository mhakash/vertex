import type { ShapeId } from '../data/shapes';
import { DISCOVERED_BY, SKILL_MAP } from '../data/skills';
import * as sk from './skills';
import { REVEALS } from '../data/reveals';
import { QUESTS, QUEST_BOARD, QUEST_MAP } from '../data/quests';
import * as qs from './quests';
import * as eco from './economy';
import { Emitter, type GameEvents } from './events';
import { LOG_CAP, attachLog } from './log';
import type { BuildJob, GameState, LogEntry, ResearchJob, ShapeCounts } from './state';

export interface DevFlags {
  speed: number;
  paused: boolean;
  instantBuild: boolean;
}

/** Fixed logic step in seconds. */
export const TICK = 0.05;

export class Game {
  readonly events = new Emitter<GameEvents>();
  readonly dev: DevFlags = { speed: 1, paused: false, instantBuild: false };
  /** Game-seconds accumulated but not yet simulated (for smooth visual interpolation). */
  lag = 0;

  constructor(public state: GameState) {
    this.normalizeSlots();
    attachLog(this);
  }

  /** Add a line to the event log (keyed lines only once per save) and announce it. */
  log(e: Omit<LogEntry, 't'>): void {
    const s = this.state;
    if (e.key && s.log.some((x) => x.key === e.key)) return;
    const entry: LogEntry = { t: s.stats.playTime, ...e };
    s.log.push(entry);
    if (s.log.length > LOG_CAP) s.log.splice(0, s.log.length - LOG_CAP);
    this.events.emit('log', entry);
  }

  // ───────────────────────── actions ─────────────────────────

  spark(): void {
    const s = this.state;
    const n = eco.sparkAmount(s);
    s.shapes.dot += n;
    s.stats.built.dot += n;
    const e = eco.sparkEnergy(s);
    s.energy += e;
    s.stats.energyEarned += e;
    s.stats.clicks++;
    this.events.emit('spark', { amount: n });
    this.checkReveals();
  }

  /** Tapping a shape on the stage gives a small burst of energy. */
  tap(id: ShapeId): number {
    const s = this.state;
    const gain = eco.tapGain(s, id);
    s.energy += gain;
    s.stats.energyEarned += gain;
    s.stats.taps++;
    this.events.emit('tap', { shape: id, gain });
    return gain;
  }

  /** Smooth 0..1 build progress for rendering (interpolates between logic ticks). */
  jobProgress(job: BuildJob): number {
    return Math.min(1, Math.max(0, (job.elapsed + this.lag) / job.duration));
  }

  freeSlot(): number {
    return this.state.slots.findIndex((sl) => !sl.job);
  }

  startBuild(id: ShapeId, slotIndex?: number, auto = false): boolean {
    const s = this.state;
    const i = slotIndex ?? this.freeSlot();
    if (i < 0 || !s.slots[i] || s.slots[i].job) {
      if (!auto) this.events.emit('fail', { reason: 'All build slots are busy' });
      return false;
    }
    if (!sk.isKnown(s, id)) {
      if (!auto) this.events.emit('fail', { reason: 'This form is still unknown — seek it in the Lattice' });
      return false;
    }
    if (!eco.canAfford(s, id)) {
      if (!auto) this.events.emit('fail', { reason: 'Not enough resources' });
      return false;
    }
    const cost = eco.energyCost(s, id);
    s.energy -= cost;
    const consumed: Partial<ShapeCounts> = {};
    for (const [k, n] of eco.recipeEntries(id)) {
      s.shapes[k] -= n;
      consumed[k] = n;
    }
    const slot = s.slots[i];
    slot.job = {
      shape: id,
      elapsed: 0,
      duration: this.dev.instantBuild ? TICK : eco.buildTime(s, id),
      paidEnergy: cost,
      paidShapes: consumed,
    };
    slot.last = id;
    this.events.emit('buildStart', { shape: id, slot: i, consumed, auto });
    return true;
  }

  cancelBuild(i: number): void {
    const slot = this.state.slots[i];
    const job = slot?.job;
    if (!job) return;
    this.state.energy += job.paidEnergy;
    for (const [k, n] of Object.entries(job.paidShapes) as [ShapeId, number][]) {
      this.state.shapes[k] += n;
    }
    slot.job = null;
    slot.repeat = false;
    this.events.emit('buildCancel', { slot: i });
  }

  toggleRepeat(i: number): void {
    const slot = this.state.slots[i];
    if (slot && eco.canRepeat(this.state)) slot.repeat = !slot.repeat;
  }

  sell(id: ShapeId, amount: number): void {
    const s = this.state;
    const value = eco.sellValue(s, id);
    const n = Math.min(Math.floor(amount), Math.floor(s.shapes[id]));
    if (n <= 0 || value <= 0) return;
    const gain = n * value;
    s.shapes[id] -= n;
    s.insight += gain;
    s.stats.sold[id] += n;
    s.stats.insightEarned += gain;
    this.events.emit('sell', { shape: id, amount: n, gain });
    this.checkReveals();
  }

  /** Start proving the next rank of a Lattice node: costs are paid now, the rank arrives when the timer ends. */
  buySkill(id: string): boolean {
    const s = this.state;
    const node = SKILL_MAP[id];
    if (!node || !sk.canBuySkill(s, node)) {
      this.events.emit('fail', { reason: s.research ? 'Already proving something' : 'Cannot prove this yet' });
      return false;
    }
    const c = sk.skillCost(s, node);
    s.energy -= c.energy;
    s.insight -= c.insight;
    for (const [k, v] of Object.entries(c.shapes) as [ShapeId, number][]) s.shapes[k] -= v;
    const duration = this.dev.instantBuild ? TICK : sk.researchTime(s, node);
    s.research = { node: id, elapsed: 0, duration, paid: c };
    this.events.emit('researchStart', { id, duration });
    return true;
  }

  /** Stop proving and get everything back. */
  cancelResearch(): void {
    const s = this.state;
    const r = s.research;
    if (!r) return;
    s.energy += r.paid.energy;
    s.insight += r.paid.insight;
    for (const [k, v] of Object.entries(r.paid.shapes) as [ShapeId, number][]) s.shapes[k] += v;
    s.research = null;
    this.events.emit('researchCancel', { id: r.node });
  }

  /** Smooth 0..1 research progress for rendering (interpolates between logic ticks). */
  researchProgress(r: ResearchJob): number {
    return Math.min(1, Math.max(0, (r.elapsed + this.lag) / r.duration));
  }

  private finishResearch(): void {
    const s = this.state;
    const id = s.research!.node;
    s.research = null;
    const node = SKILL_MAP[id];
    if (!node || sk.isMaxed(s, node)) return; // e.g. dev "Max Lattice" got there first
    s.skills[id] = (s.skills[id] ?? 0) + 1;
    s.skillRev++;
    s.stats.skillsBought++;
    this.normalizeSlots();
    this.events.emit('skill', { id, rank: s.skills[id] });
  }

  /**
   * Claim a finished quest: shapes are delivered and Energy/Insight donated (they're gone),
   * then the reward arrives. Boons are permanent and count like Lattice effects.
   */
  claimQuest(id: string): boolean {
    const s = this.state;
    const q = QUEST_MAP[id];
    if (!q || !s.quests.active[id]) return false;
    if (!qs.isComplete(s, id)) {
      this.events.emit('fail', { reason: 'This quest is not finished yet' });
      return false;
    }
    for (const r of q.goal) {
      if (r.kind === 'deliver') s.shapes[r.shape] -= r.n;
      else if (r.kind === 'energy') s.energy -= r.n;
      else if (r.kind === 'insight') s.insight -= r.n;
    }
    this.solve(id);
    return true;
  }

  /** Give a quest's reward and move it from the board to the solved list. */
  private solve(id: string): void {
    const s = this.state;
    const rw = QUEST_MAP[id].reward;
    s.energy += rw.energy;
    s.stats.energyEarned += rw.energy;
    s.insight += rw.insight;
    s.stats.insightEarned += rw.insight;
    for (const [k, n] of Object.entries(rw.shapes) as [ShapeId, number][]) s.shapes[k] += n;
    delete s.quests.active[id];
    s.quests.done[id] = s.stats.playTime;
    if (rw.effects.length) {
      s.skillRev++; // boons feed mods()
      this.normalizeSlots();
    }
    this.events.emit('questDone', { id });
    this.checkReveals();
    this.fillBoard();
  }

  /** Put newly eligible quests on the board, in config order, while there's room. */
  fillBoard(): void {
    const s = this.state;
    if (!qs.questsOpen(s)) return;
    let open = Object.keys(s.quests.active).length;
    if (open >= QUEST_BOARD) return;
    for (const q of QUESTS) {
      if (open >= QUEST_BOARD) break;
      if (!qs.eligible(s, q)) continue;
      s.quests.active[q.id] = qs.baseFor(s, q);
      open++;
      this.events.emit('questNew', { id: q.id });
    }
  }

  buyPulse(): boolean {
    const s = this.state;
    const cost = eco.pulseCost(s);
    if (s.energy < cost) {
      this.events.emit('fail', { reason: 'Not enough Energy' });
      return false;
    }
    s.energy -= cost;
    s.pulseLevel++;
    this.events.emit('pulse', { level: s.pulseLevel });
    return true;
  }

  buyTempo(): boolean {
    const s = this.state;
    const cost = eco.tempoCost(s);
    if (s.energy < cost) {
      this.events.emit('fail', { reason: 'Not enough Energy' });
      return false;
    }
    s.energy -= cost;
    s.tempoLevel++;
    this.events.emit('tempo', { level: s.tempoLevel });
    return true;
  }

  // ───────────────────────── simulation ─────────────────────────

  update(dt: number): void {
    const s = this.state;
    s.stats.playTime += dt;
    this.normalizeSlots();

    const eps = eco.energyPerSecond(s);
    s.energy += eps * dt;
    s.stats.energyEarned += eps * dt;

    const ir = eco.insightRate(s);
    if (ir > 0) {
      s.insight += ir * dt;
      s.stats.insightEarned += ir * dt;
    }

    const pulse = eco.pulseRate(s);
    if (pulse > 0) {
      s.shapes.dot += pulse * dt;
      s.stats.built.dot += pulse * dt;
    }

    if (s.research) {
      s.research.elapsed += dt;
      if (s.research.elapsed >= s.research.duration) this.finishResearch();
    }

    s.slots.forEach((slot, i) => {
      const job = slot.job;
      if (job) {
        job.elapsed += dt;
        if (job.elapsed >= job.duration) {
          slot.job = null;
          s.shapes[job.shape] += 1;
          s.stats.built[job.shape] += 1;
          this.events.emit('buildComplete', { shape: job.shape, slot: i });
        }
      }
      if (!slot.job && slot.repeat && slot.last && eco.canRepeat(s)) {
        if (eco.canAfford(s, slot.last)) this.startBuild(slot.last, i, true);
      }
    });

    this.checkReveals();
    this.fillBoard();
  }

  /** Dev: fast-forward time without animations/sounds. */
  simulate(seconds: number): void {
    this.events.muted = true;
    const step = 0.1;
    let left = seconds;
    while (left > 0) {
      const d = Math.min(step, left);
      this.update(d);
      left -= d;
    }
    this.events.muted = false;
  }

  /** Dev: finish all running builds on the next tick. */
  completeBuilds(): void {
    for (const slot of this.state.slots) if (slot.job) slot.job.elapsed = slot.job.duration;
    if (this.state.research) this.state.research.elapsed = this.state.research.duration;
  }

  /** Dev: reveal every feature and discover every shape. */
  revealAll(): void {
    const s = this.state;
    for (const r of REVEALS) s.revealed[r.key] = true;
    for (const node of Object.values(DISCOVERED_BY)) s.skills[node!] = Math.max(1, s.skills[node!] ?? 0);
    s.skillRev++;
  }

  /** Dev: solve every quest on the board (no goods taken), then whatever appears next, up to `rounds` boards. */
  solveQuests(rounds = 1): void {
    for (let i = 0; i < rounds; i++) {
      const ids = Object.keys(this.state.quests.active);
      if (!ids.length) break;
      for (const id of ids) this.solve(id);
    }
  }

  checkReveals(): void {
    const s = this.state;
    for (const r of REVEALS) {
      if (!s.revealed[r.key] && r.when(s)) {
        s.revealed[r.key] = true;
        this.events.emit('reveal', { key: r.key, message: r.message });
      }
    }
  }

  private normalizeSlots(): void {
    const n = eco.slotCount(this.state);
    while (this.state.slots.length < n) {
      this.state.slots.push({ job: null, repeat: false, last: null });
    }
  }
}
