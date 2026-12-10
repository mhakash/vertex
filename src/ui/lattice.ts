/**
 * The Lattice — skill tree view (full-screen overlay).
 * Radial SVG tree; drag to pan, wheel to zoom, click a node for details.
 */
import { BRANCHES, LATTICE_LAYOUT, MAX_RING, SKILLS, SKILL_MAP, discoveryOf, type SkillNode } from '../data/skills';
import { SHAPES, SHAPE_IDS, type ShapeId } from '../data/shapes';
import * as sk from '../core/skills';
import { fmt, fmtInt } from '../core/format';
import type { Game } from '../core/game';
import { drawShape, iconSvg, svg } from '../render/geometry';
import { h, setText } from './dom';

const RING = LATTICE_LAYOUT.ringSpacing; // px between rings
const LANE = LATTICE_LAYOUT.laneSpacing; // arc px per lane unit
const TAU = Math.PI * 2;

interface NodeView {
  node: SkillNode;
  g: SVGGElement;
  pips: SVGCircleElement[];
  level: SVGTextElement;
  label: SVGTextElement;
  icon: SVGGElement;
  /** Discovery nodes: a "?" shown in place of the icon until the shape is discovered. */
  mystery: SVGTextElement | null;
  unknown: SVGTextElement;
  edges: SVGLineElement[];
  x: number;
  y: number;
}

function nodePos(n: SkillNode): { x: number; y: number } {
  const rad = n.ring * RING;
  const a = (BRANCHES[n.branch].angle * Math.PI) / 180 + (n.lane * LANE) / rad;
  return { x: Math.cos(a) * rad, y: Math.sin(a) * rad };
}

const isShape = (icon: string): icon is ShapeId => (SHAPE_IDS as string[]).includes(icon);

/** A discovery node is named after its shape once proven (before that, only its riddle-like name shows). */
function nodeName(n: SkillNode, rank: number): string {
  const shape = discoveryOf(n);
  return shape && rank > 0 ? SHAPES[shape].name : n.name;
}

export class Lattice {
  readonly el: HTMLElement;
  private svgEl: SVGSVGElement;
  private viewport: SVGGElement;
  private views = new Map<string, NodeView>();
  private selected: string | null = null;
  private view = { x: 0, y: 0, k: 1 };
  private detail!: {
    root: HTMLElement;
    icon: HTMLElement;
    name: HTMLElement;
    meta: HTMLElement;
    flavor: HTMLElement;
    now: HTMLElement;
    next: HTMLElement;
    cost: HTMLElement;
    btn: HTMLButtonElement;
  };
  private costKey = '';
  isOpen = false;

  constructor(private game: Game) {
    this.el = h('div', { attrs: { id: 'lattice' } });
    this.el.hidden = true;
    document.getElementById('app')!.append(this.el);

    const head = h('div', { class: 'lattice-head' }, [
      h('div', { class: 'lattice-title', text: 'The Lattice' }),
      h('div', { class: 'lattice-hint', text: 'drag to move · scroll to zoom · L / Esc to close' }),
    ]);
    const close = h('button', { class: 'icon-btn lattice-close', text: '✕', title: 'Close (Esc)' });
    close.addEventListener('click', () => this.close());
    head.append(close);

    this.svgEl = svg('svg', { class: 'lattice-svg' });
    this.viewport = svg('g', {}, this.svgEl);
    this.buildTree();
    this.buildDetail();
    this.el.append(this.svgEl, head, this.detail.root);
    this.bindInput();

    game.events.on('skill', (e) => {
      const v = this.views.get(e.id);
      if (!v) return;
      v.g.classList.remove('just');
      void v.g.getBoundingClientRect();
      v.g.classList.add('just');
    });

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'Escape' && this.isOpen) this.close();
      if ((e.key === 'l' || e.key === 'L') && this.game.state.revealed.lattice) this.toggle();
    });
  }

  open(): void {
    this.isOpen = true;
    this.el.hidden = false;
    this.update();
    this.fit();
  }

  close(): void {
    this.isOpen = false;
    this.el.hidden = true;
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  /** Open the Lattice with a node selected (e.g. from an "Unknown form" row). */
  focus(id: string): void {
    if (!this.game.state.revealed.lattice) return;
    this.open();
    if (this.views.get(id)?.g.classList.contains('open')) this.select(id);
  }

  // ───────────────────────── build ─────────────────────────

  private buildTree(): void {
    // Ring guides
    const guides = svg('g', { class: 'lat-guides' }, this.viewport);
    for (let r = 1; r <= MAX_RING; r++) svg('circle', { r: r * RING, class: 'lat-ring' }, guides);

    // Branch labels
    for (const b of Object.values(BRANCHES)) {
      const a = (b.angle * Math.PI) / 180;
      const t = svg(
        'text',
        { x: Math.cos(a) * RING * (MAX_RING + 0.85), y: Math.sin(a) * RING * (MAX_RING + 0.85), class: 'lat-branch', fill: b.color, 'text-anchor': 'middle' },
        guides,
      );
      t.textContent = b.name.toUpperCase();
    }

    const edgeLayer = svg('g', { class: 'lat-edges' }, this.viewport);
    // Origin
    const origin = svg('g', { class: 'lat-origin' }, this.viewport);
    svg('circle', { r: 30, class: 'lat-origin-halo' }, origin);
    svg('circle', { r: 9, fill: '#e8f4ff', filter: 'url(#glow)' }, origin);
    const nodeLayer = svg('g', { class: 'lat-nodes' }, this.viewport);

    for (const n of SKILLS) {
      const { x, y } = nodePos(n);
      const color = BRANCHES[n.branch].color;
      const g = svg('g', { class: 'lat-node', transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`, 'data-node': n.id }, nodeLayer);
      g.style.setProperty('--c', color);
      svg('circle', { r: 34, class: 'lat-hit' }, g);
      svg('circle', { r: 24, class: 'lat-bg' }, g);

      const icon = svg('g', { class: 'lat-icon' }, g);
      if (isShape(n.icon)) drawShape(n.icon, n.icon === 'dot' ? 18 : 11, icon);
      else {
        const t = svg('text', { class: 'lat-glyph', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, icon);
        t.textContent = n.icon;
      }
      let mystery: SVGTextElement | null = null;
      if (discoveryOf(n)) {
        mystery = svg('text', { class: 'lat-glyph lat-mystery', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
        mystery.textContent = '?';
      }
      const unknown = svg('text', { class: 'lat-unknown', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
      unknown.textContent = '?';

      const pips: SVGCircleElement[] = [];
      if (n.maxRank > 1) {
        for (let i = 0; i < n.maxRank; i++) {
          const a = -Math.PI / 2 + ((i - (n.maxRank - 1) / 2) * TAU) / 14;
          pips.push(svg('circle', { cx: Math.cos(a) * 31, cy: Math.sin(a) * 31, r: 2.6, class: 'lat-pip' }, g));
        }
      }
      const level = svg('text', { y: -33, class: 'lat-level', 'text-anchor': 'middle' }, g);
      const label = svg('text', { y: 42, class: 'lat-label', 'text-anchor': 'middle' }, g);
      label.textContent = n.name;

      const edges: SVGLineElement[] = [];
      const parents = n.requires.length ? n.requires.map((r) => nodePos(SKILL_MAP[r])) : [{ x: 0, y: 0 }];
      for (const p of parents) {
        edges.push(svg('line', { x1: p.x, y1: p.y, x2: x, y2: y, class: 'lat-edge' }, edgeLayer));
        edges[edges.length - 1].style.setProperty('--c', color);
      }
      this.views.set(n.id, { node: n, g, pips, level, label, icon, mystery, unknown, edges, x, y });
    }
  }

  private buildDetail(): void {
    const icon = h('div', { class: 'ld-icon' });
    const name = h('div', { class: 'ld-name' });
    const meta = h('div', { class: 'ld-meta' });
    const flavor = h('div', { class: 'ld-flavor' });
    const now = h('div', { class: 'ld-effect' });
    const next = h('div', { class: 'ld-effect ld-next' });
    const cost = h('div', { class: 'ld-cost' });
    const btn = h('button', { class: 'ld-btn', text: 'Prove' });
    btn.addEventListener('click', () => {
      if (this.selected) this.game.buySkill(this.selected);
      this.update();
    });
    const root = h('div', { class: 'lattice-detail' }, [
      h('div', { class: 'ld-head' }, [icon, h('div', {}, [name, meta])]),
      flavor,
      h('div', { class: 'ld-section', text: 'Effect' }),
      now,
      next,
      h('div', { class: 'ld-section', text: 'Cost' }),
      cost,
      btn,
    ]);
    root.hidden = true;
    this.detail = { root, icon, name, meta, flavor, now, next, cost, btn };
  }

  // ───────────────────────── input ─────────────────────────

  private bindInput(): void {
    let down: { x: number; y: number; vx: number; vy: number } | null = null;
    let moved = false;

    this.svgEl.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y };
      moved = false;
      this.svgEl.setPointerCapture(e.pointerId);
    });
    this.svgEl.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      if (!moved && Math.hypot(dx, dy) > 4) moved = true;
      if (moved) {
        this.view.x = down.vx + dx;
        this.view.y = down.vy + dy;
        this.applyView();
      }
    });
    this.svgEl.addEventListener('pointerup', (e) => {
      if (!down) return;
      down = null;
      if (moved) return;
      // A click: find the node under the pointer.
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-node]');
      const id = target?.getAttribute('data-node') ?? null;
      this.select(id && this.views.get(id)?.g.classList.contains('open') ? id : null);
    });
    this.svgEl.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const r = this.svgEl.getBoundingClientRect();
        const cx = e.clientX - r.left - r.width / 2;
        const cy = e.clientY - r.top - r.height / 2;
        const k2 = Math.min(2.5, Math.max(0.3, this.view.k * Math.exp(-e.deltaY * 0.0015)));
        // keep the point under the cursor fixed
        const wx = (cx - this.view.x) / this.view.k;
        const wy = (cy - this.view.y) / this.view.k;
        this.view.k = k2;
        this.view.x = cx - wx * k2;
        this.view.y = cy - wy * k2;
        this.applyView();
      },
      { passive: false },
    );
    window.addEventListener('resize', () => this.isOpen && this.applyView());
  }

  /** Fit the view to the currently visible part of the tree. */
  private fit(): void {
    const r = this.svgEl.getBoundingClientRect();
    let minX = -60, maxX = 60, minY = -60, maxY = 60;
    for (const v of this.views.values()) {
      if (v.g.classList.contains('hidden')) continue;
      minX = Math.min(minX, v.x - 70);
      maxX = Math.max(maxX, v.x + 70);
      minY = Math.min(minY, v.y - 50);
      maxY = Math.max(maxY, v.y + 60);
    }
    const availW = r.width - 360; // leave room for the detail panel
    const availH = r.height - 90;
    const k = Math.max(0.45, Math.min(1.25, availW / (maxX - minX), availH / (maxY - minY)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    this.view = { x: -cx * k - 170, y: -cy * k + 20, k };
    this.applyView();
  }

  private applyView(): void {
    const r = this.svgEl.getBoundingClientRect();
    const { x, y, k } = this.view;
    this.viewport.setAttribute('transform', `translate(${(r.width / 2 + x).toFixed(1)} ${(r.height / 2 + y).toFixed(1)}) scale(${k.toFixed(3)})`);
  }

  private select(id: string | null): void {
    if (this.selected) this.views.get(this.selected)?.g.classList.remove('selected');
    this.selected = id;
    this.costKey = '';
    if (id) this.views.get(id)?.g.classList.add('selected');
    this.update();
  }

  // ───────────────────────── update ─────────────────────────

  update(): void {
    if (!this.isOpen) return;
    const s = this.game.state;
    for (const v of this.views.values()) {
      const n = v.node;
      const vis = sk.visibility(s, n);
      const rank = sk.rankOf(s, n.id);
      const g = v.g;
      g.classList.toggle('hidden', vis === 'hidden');
      g.classList.toggle('open', vis === 'open');
      g.classList.toggle('unknown', vis === 'unknown');
      g.classList.toggle('owned', rank > 0);
      g.classList.toggle('maxed', sk.isMaxed(s, n));
      g.classList.toggle('affordable', sk.canBuySkill(s, n));
      v.pips.forEach((p, i) => p.classList.toggle('on', i < rank));
      setText(v.level, n.maxRank === 0 && rank > 0 ? `∞ ${rank}` : '');
      setText(v.label, vis === 'unknown' ? '?' : nodeName(n, rank));
      if (v.mystery) {
        // Until it's discovered, a discovery node hides its shape.
        v.icon.style.display = rank > 0 ? '' : 'none';
        v.mystery.style.display = rank > 0 || vis === 'unknown' ? 'none' : '';
      }
      const parentOwned = n.requires.length === 0 || n.requires.every((r) => sk.rankOf(s, r) > 0);
      for (const e of v.edges) {
        e.classList.toggle('hidden', vis === 'hidden');
        e.classList.toggle('active', parentOwned && vis !== 'hidden');
        e.classList.toggle('owned', rank > 0);
      }
    }
    this.updateDetail();
  }

  private updateDetail(): void {
    const d = this.detail;
    const id = this.selected;
    d.root.hidden = !id;
    if (!id) return;
    const s = this.game.state;
    const n = SKILL_MAP[id];
    const rank = sk.rankOf(s, id);
    const maxed = sk.isMaxed(s, n);
    const branch = BRANCHES[n.branch];
    d.root.style.setProperty('--c', branch.color);

    const hideIcon = !!discoveryOf(n) && rank === 0;
    const iconKey = `${id}|${hideIcon}`;
    if (d.icon.dataset.id !== iconKey) {
      d.icon.dataset.id = iconKey;
      d.icon.replaceChildren(
        hideIcon ? h('span', { class: 'ld-glyph', text: '?' })
        : isShape(n.icon) ? iconSvg(n.icon, 34) : h('span', { class: 'ld-glyph', text: n.icon }),
      );
    }
    setText(d.name, nodeName(n, rank));
    setText(d.meta, `${branch.name} · ${n.maxRank === 0 ? `Rank ${rank} · endless` : `Rank ${rank} / ${n.maxRank}`}`);
    setText(d.flavor, `“${n.flavor}”`);
    setText(d.now, rank > 0 ? n.effects.map((e) => sk.describeEffect(e, rank, s)).join(' · ') : 'Not yet proven');
    setText(d.next, maxed ? 'Mastered' : `Next: ${n.effects.map((e) => sk.describeEffect(e, rank + 1, s)).join(' · ')}`);

    // Cost lines (rebuild only when the numbers change)
    const c = sk.skillCost(s, n);
    const key = `${rank}|${maxed}|${c.energy}|${c.insight}|${JSON.stringify(c.shapes)}`;
    if (key !== this.costKey) {
      this.costKey = key;
      const lines: HTMLElement[] = [];
      if (!maxed) {
        if (c.energy) lines.push(h('div', { class: 'ld-cost-line', attrs: { 'data-k': 'energy' } }, [h('span', { class: 'ld-ci', text: 'E' }), h('span', { text: fmt(c.energy) })]));
        if (c.insight) lines.push(h('div', { class: 'ld-cost-line', attrs: { 'data-k': 'insight' } }, [h('span', { class: 'ld-ci ld-ci-insight', text: '◇' }), h('span', { text: fmt(c.insight) })]));
        for (const [k, v] of Object.entries(c.shapes) as [ShapeId, number][]) {
          lines.push(h('div', { class: 'ld-cost-line', attrs: { 'data-k': k } }, [iconSvg(k, 16), h('span', { text: `${fmtInt(v)} ${SHAPES[k].plural}` })]));
        }
      }
      d.cost.replaceChildren(...lines);
    }
    for (const line of Array.from(d.cost.children) as HTMLElement[]) {
      const k = line.dataset.k!;
      const have = k === 'energy' ? s.energy : k === 'insight' ? s.insight : s.shapes[k as ShapeId];
      const need = k === 'energy' ? c.energy : k === 'insight' ? c.insight : c.shapes[k as ShapeId]!;
      line.classList.toggle('short', have < need);
    }

    const can = sk.canBuySkill(s, n);
    d.btn.disabled = !can;
    setText(d.btn, maxed ? 'Mastered' : rank > 0 ? `Advance to rank ${rank + 1}` : 'Prove');
  }
}
