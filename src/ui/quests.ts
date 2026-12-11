/**
 * The Quests tab: a hint while the board is sealed (opens its Lattice node), then a compact card per
 * open quest (name, goals with counts, reward chips; the flavor line is the card's tooltip), and a list
 * of solved ones. Only quests on the board are ever shown: future ones stay a surprise.
 *
 * Claiming plays a small celebration: the card seals itself with a drawn check and a shine, sparks
 * burst from the button, the rewards fly to their counters (which bump), boons float up, then the card
 * folds away. All one-shot transform/opacity animations (Web Animations API), no filters.
 */
import { QUEST_MAP, type QuestDef } from '../data/quests';
import { SHAPES, type ShapeId } from '../data/shapes';
import { SKILLS } from '../data/skills';
import * as qs from '../core/quests';
import { isKnown } from '../core/skills';
import type { Game } from '../core/game';
import { iconSvg, svg } from '../render/geometry';
import { glyph, h, setText } from './dom';

/** The Lattice node that opens the board. */
export const QUEST_NODE = SKILLS.find((n) => n.effects.some((e) => e.kind === 'unlock' && e.feature === 'quests'))?.id;

const GOLD = '#ffd58a';
const SPARK_COLORS = [GOLD, '#7fdbff', '#c9a7ff', '#e8f4ff'];

/** Small glyphs for goals that don't name a shape. */
const GOAL_GLYPH: Partial<Record<qs.GoalProgress['req']['kind'], string>> = {
  energy: '⚡', insight: '◇', rank: '✳', ranks: '✳', sell: '◇', sparks: '✦', taps: '≋',
  pulse: '♩', tempo: '♩', rate: '∿', slots: '∥', repeating: '⟲',
};

interface GoalRow {
  root: HTMLElement;
  icon: HTMLElement;
  text: HTMLElement;
  count: HTMLElement;
  fill: HTMLElement;
}

interface Card {
  root: HTMLElement;
  icon: HTMLElement;
  goals: GoalRow[];
  btn: HTMLButtonElement;
  /** Playing its claim animation: no longer on the board, removed when the animation ends. */
  solving: boolean;
}

/** Icon: the quest's own, else the first shape its goals name ("?" while that shape is unknown). */
function iconKey(s: Game['state'], q: QuestDef): string {
  if (q.icon) return q.icon;
  const r = q.goal.find((g) => 'shape' in g);
  if (!r || !('shape' in r)) return '§';
  return isKnown(s, r.shape) ? r.shape : '?';
}

const iconEl = (k: string, size: number) =>
  k in SHAPES ? iconSvg(k as ShapeId, size) : h('span', { class: 'quest-glyph', text: glyph(k) });

const centerOf = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, ok: r.width > 0 && r.height > 0 };
};

/** Restart a one-shot CSS animation class. */
function bump(el: Element | null): void {
  if (!el) return;
  el.classList.remove('bump');
  void (el as HTMLElement).offsetWidth;
  el.classList.add('bump');
}

export class QuestBoard {
  private hint: HTMLButtonElement;
  private list = h('div', { class: 'quest-list' });
  private empty = h('div', { class: 'quest-note', text: 'No open problems right now. New ones appear as you grow.' });
  private more = h('div', { class: 'quest-note', text: 'More problems reveal themselves as you discover new forms.' });
  private solved = h('details', { class: 'quest-solved' });
  private solvedSummary = h('summary');
  private solvedList = h('div', { class: 'quest-solved-list' });
  private solvedCount = -1;
  private cards = new Map<string, Card>();
  /** Quests already checked as ready this session (the log dedupes across sessions). */
  private announced = new Set<string>();
  /** Fixed layer for sparks and flying rewards (above the panels, below toasts). */
  private fx = h('div', { class: 'quest-fx' });
  private lastCelebration = 0;

  constructor(
    private game: Game,
    pane: HTMLElement,
    focusNode: (id: string) => void,
  ) {
    this.hint = h('button', { class: 'row row-mystery quest-hint', title: 'Open the Lattice at the Book of Problems' }, [
      h('span', { class: 'row-icon' }, [h('span', { class: 'row-glyph row-glyph-mystery', text: '§' })]),
      h('span', { class: 'row-main' }, [
        h('span', { class: 'row-title', text: 'The board is sealed' }),
        h('span', { class: 'row-sub', text: `Prove the Book of Problems in the Lattice ${glyph('✳')}` }),
      ]),
    ]);
    this.hint.addEventListener('click', () => QUEST_NODE && focusNode(QUEST_NODE));
    this.solved.append(this.solvedSummary, this.solvedList);
    pane.append(this.hint, this.list, this.empty, this.more, this.solved);
    document.getElementById('app')!.append(this.fx);
    game.events.on('questDone', (e) => this.celebrate(e.id));
  }

  /** Open quests whose goals are all met (for the tab badge). */
  readyCount(): number {
    const s = this.game.state;
    return Object.keys(s.quests.active).filter((id) => qs.isComplete(s, id)).length;
  }

  /** Every UI tick: announce finished quests; redraw cards only while the tab is visible. */
  update(visible: boolean): void {
    const s = this.game.state;
    const open = qs.questsOpen(s);
    const ids = Object.keys(s.quests.active);
    for (const id of ids) {
      if (!this.announced.has(id) && qs.isComplete(s, id)) {
        this.announced.add(id);
        // Keyed: logged (and toasted) once per save, not again on every reload.
        this.game.log({ kind: 'quest', text: `Quest ready: ${QUEST_MAP[id].name}`, key: `ready:${id}` });
      }
    }
    if (!visible) return;

    this.hint.hidden = open;
    this.empty.hidden = !open || ids.length > 0;
    this.more.hidden = !open;
    // New quests always join at the end of the board, so appending keeps its order
    // (and a card that's folding away stays where it is).
    for (const [id, c] of this.cards) {
      if (!c.solving && !s.quests.active[id]) {
        c.root.remove();
        this.cards.delete(id);
      }
    }
    for (const id of ids) {
      if (!this.cards.has(id)) this.list.append(this.makeCard(QUEST_MAP[id]).root);
      this.updateCard(id);
    }

    const done = Object.keys(s.quests.done);
    this.solved.hidden = done.length === 0;
    if (done.length !== this.solvedCount) {
      this.solvedCount = done.length;
      setText(this.solvedSummary, `Solved · ${done.length}`);
      this.solvedList.replaceChildren(
        ...done.reverse().map((id) => h('div', { class: 'quest-solved-item', text: QUEST_MAP[id]?.name ?? id })),
      );
    }
  }

  private makeCard(q: QuestDef): Card {
    const s = this.game.state;
    const icon = h('span', { class: 'quest-icon' });
    const goals = q.goal.map((): GoalRow => {
      const gi = h('span', { class: 'quest-goal-icon' });
      const text = h('span', { class: 'quest-goal-text' });
      const count = h('span', { class: 'quest-goal-count' });
      const fill = h('span', { class: 'quest-goal-fill' });
      const root = h('div', { class: 'quest-goal' }, [gi, text, count, h('span', { class: 'quest-goal-bar' }, [fill])]);
      return { root, icon: gi, text, count, fill };
    });
    const chips = qs.rewardChips(q.reward, s).map((c) =>
      h('span', { class: `quest-chip quest-chip-${c.kind}`, title: c.title }, [
        c.kind === 'boon' ? h('span', { class: 'quest-chip-star', text: '✦' }) : null,
        c.shape ? iconSvg(c.shape, 12) : null,
        h('span', { text: c.text }),
      ]),
    );
    const btn = h('button', { class: 'quest-btn', text: qs.consumes(q) ? 'Deliver & claim' : 'Claim' });
    btn.hidden = true;
    btn.addEventListener('click', () => this.game.claimQuest(q.id));
    const root = h('div', { class: 'quest reveal-in', title: q.flavor }, [
      h('div', { class: 'quest-head' }, [icon, h('span', { class: 'quest-name', text: q.name })]),
      h('div', { class: 'quest-goals' }, goals.map((g) => g.root)),
      h('div', { class: 'quest-reward' }, chips),
      btn,
    ]);
    const card: Card = { root, icon, goals, btn, solving: false };
    this.cards.set(q.id, card);
    return card;
  }

  private updateCard(id: string): void {
    const s = this.game.state;
    const q = QUEST_MAP[id];
    const c = this.cards.get(id)!;
    const k = iconKey(s, q);
    if (c.icon.dataset.k !== k) {
      c.icon.dataset.k = k;
      c.icon.replaceChildren(iconEl(k, 18));
    }
    const prog = qs.progress(s, id);
    prog.forEach((p, i) => {
      const g = c.goals[i];
      const gk = 'shape' in p.req ? (isKnown(s, p.req.shape) ? p.req.shape : '?') : (GOAL_GLYPH[p.req.kind] ?? '·');
      if (g.icon.dataset.k !== gk) {
        g.icon.dataset.k = gk;
        // A lone goal with the card's own icon would just repeat it.
        g.icon.replaceChildren(prog.length === 1 && gk === k ? '' : iconEl(gk, 12));
      }
      setText(g.text, qs.describeGoal(s, p.req));
      setText(g.count, p.met ? '✓' : qs.describeCount(p));
      g.root.classList.toggle('met', p.met);
      g.fill.style.transform = `scaleX(${Math.min(1, Math.max(0, p.have / p.need)).toFixed(3)})`;
    });
    const done = prog.every((p) => p.met);
    // The button only appears when it can be used: shorter cards, and a ready quest stands out.
    c.btn.hidden = !done;
    c.root.classList.toggle('ready', done);
  }

  // ───────────────────────── celebration ─────────────────────────

  private celebrate(id: string): void {
    const c = this.cards.get(id);
    const q = QUEST_MAP[id];
    if (!c || c.solving || !q) return;
    c.solving = true;
    const now = performance.now();
    // Bulk solves (dev) would stack dozens of these: only the card folds, the rest is skipped.
    const rich = now - this.lastCelebration > 250 && c.root.isConnected && centerOf(c.root).ok;
    this.lastCelebration = now;

    // The card seals itself: a drawn check replaces the icon, a shine sweeps across.
    c.root.classList.remove('ready', 'reveal-in');
    c.root.classList.add('solving');
    const seal = svg('svg', { width: 20, height: 20, viewBox: '0 0 20 20', class: 'quest-seal' });
    svg('circle', { cx: 10, cy: 10, r: 8.5, pathLength: 1 }, seal);
    svg('path', { d: 'M5.8 10.4 L8.7 13.2 L14.4 7.2', pathLength: 1 }, seal);
    c.icon.dataset.k = '';
    c.icon.replaceChildren(seal);
    c.btn.disabled = true;
    setText(c.btn, 'Solved');

    if (rich) {
      const from = centerOf(c.btn.hidden ? c.root : c.btn);
      this.sparks(from.x, from.y);
      this.flyRewards(q, centerOf(c.root));
    }
    window.setTimeout(() => this.fold(id, c), 950);
  }

  /** Fold the card away (height to zero), then drop it. */
  private fold(id: string, c: Card): void {
    const done = () => {
      c.root.remove();
      if (this.cards.get(id) === c) this.cards.delete(id);
    };
    if (!c.root.isConnected || !c.root.offsetHeight) return done();
    const hgt = c.root.offsetHeight;
    const a = c.root.animate(
      [
        { height: `${hgt}px`, opacity: 1, transform: 'scale(1)' },
        { height: '0px', opacity: 0, transform: 'scale(0.96)', paddingTop: '0px', paddingBottom: '0px', marginBottom: '-8px', borderWidth: '0px' },
      ],
      { duration: 420, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
    );
    a.onfinish = done;
  }

  /** A ring of soft sparks bursting from a point. */
  private sparks(x: number, y: number): void {
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const d = 38 + Math.random() * 56;
      const size = 3 + Math.random() * 3;
      const color = SPARK_COLORS[i % SPARK_COLORS.length];
      const p = h('span', { class: 'quest-spark' });
      p.style.width = p.style.height = `${size}px`;
      p.style.background = color;
      p.style.boxShadow = `0 0 ${size * 2}px ${color}`;
      this.fx.append(p);
      const at = (dx: number, dy: number, s: number) => `translate(${x + dx - size / 2}px, ${y + dy - size / 2}px) scale(${s})`;
      p.animate(
        [
          { transform: at(0, 0, 0.4), opacity: 0 },
          { transform: at(Math.cos(a) * d * 0.55, Math.sin(a) * d * 0.55, 1.2), opacity: 1, offset: 0.25 },
          { transform: at(Math.cos(a) * d, Math.sin(a) * d + 10, 0.2), opacity: 0 },
        ],
        { duration: 720 + Math.random() * 380, easing: 'cubic-bezier(.2,.7,.3,1)' },
      ).onfinish = () => p.remove();
    }
  }

  /** Each reward flies in an arc from the card to its counter, which bumps when it lands. Boons float up. */
  private flyRewards(q: QuestDef, from: { x: number; y: number }): void {
    const energyBox = document.querySelector('.res-energy .res-val');
    const insightBox = document.querySelector('.res-insight .res-val');
    const chips = qs.rewardChips(q.reward, this.game.state);
    let delay = 160;
    for (const chip of chips) {
      if (chip.kind === 'boon') {
        this.floatUp(chip.text, from, delay);
        delay += 260;
        continue;
      }
      const target =
        chip.kind === 'insight' ? insightBox
        : chip.kind === 'energy' ? energyBox
        : document.querySelector(`.inv-${chip.shape}`);
      const to = target ? centerOf(target) : null;
      const dest = to?.ok ? to : energyBox ? centerOf(energyBox) : null;
      if (!dest) continue;
      const el = h('span', { class: `quest-fly quest-chip-${chip.kind}` }, [
        chip.shape ? iconSvg(chip.shape, 14) : null,
        h('span', { text: chip.kind === 'shape' ? `+${chip.text}` : `+${chip.text}` }),
      ]);
      this.fx.append(el);
      const w = el.offsetWidth;
      const hh = el.offsetHeight;
      const pos = (x: number, y: number, s: number) => `translate(${x - w / 2}px, ${y - hh / 2}px) scale(${s})`;
      // Arc: rise from the card first, then swoop to the counter.
      const midX = from.x + (dest.x - from.x) * 0.35;
      const midY = Math.min(from.y, dest.y) - 60;
      const anim = el.animate(
        [
          { transform: pos(from.x, from.y, 0.6), opacity: 0 },
          { transform: pos(from.x, from.y - 26, 1.15), opacity: 1, offset: 0.18 },
          { transform: pos(midX, midY, 1), opacity: 1, offset: 0.55 },
          { transform: pos(dest.x, dest.y, 0.55), opacity: 0.2 },
        ],
        { duration: 1050, delay, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'backwards' },
      );
      anim.onfinish = () => {
        el.remove();
        bump(target && to?.ok ? target : energyBox);
      };
      delay += 140;
    }
  }

  private floatUp(text: string, from: { x: number; y: number }, delay: number): void {
    const el = h('span', { class: 'quest-boon-float', text: `✦ ${text}` });
    this.fx.append(el);
    const w = el.offsetWidth;
    const pos = (dy: number, s: number) => `translate(${from.x - w / 2}px, ${from.y + dy}px) scale(${s})`;
    el.animate(
      [
        { transform: pos(10, 0.8), opacity: 0 },
        { transform: pos(-14, 1.05), opacity: 1, offset: 0.25 },
        { transform: pos(-30, 1), opacity: 1, offset: 0.7 },
        { transform: pos(-52, 0.98), opacity: 0 },
      ],
      { duration: 1700, delay, easing: 'ease-out', fill: 'backwards' },
    ).onfinish = () => el.remove();
  }
}
