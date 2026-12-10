/**
 * The animated SVG stage. It reads game state every frame and keeps a pool of
 * visual instances per shape type (capped). It never mutates game state except
 * through Game actions (spark / tap).
 */
import { SHAPES, SHAPE_IDS, type ShapeId } from '../data/shapes';
import type { Game } from '../core/game';
import type { Synth } from '../audio/synth';
import { fmt } from '../core/format';
import { drawShape, hexA, outline, svg } from './geometry';

interface Vec {
  x: number;
  y: number;
}

interface Vis {
  id: ShapeId;
  g: SVGGElement;
  seed: { a: number; r: number; p: number; dir: number; sp: number };
  born: number;
  slot: number;
  x: number;
  y: number;
  rot: number;
  lastTap: number;
}

interface Flight {
  g: SVGGElement;
  from: Vec;
  rot: number;
  start: number;
  dur: number;
  mode: 'absorb' | 'dissolve';
}

interface Fx {
  el: SVGElement;
  start: number;
  dur: number;
  kind: 'ring' | 'text';
  x: number;
  y: number;
  r0: number;
  r1: number;
}

const SIZE: Record<ShapeId, number> = { dot: 16, line: 17, triangle: 19, square: 16 };
const TAU = Math.PI * 2;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const easeIn = (k: number) => k * k * k;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export class Stage {
  private layers = {} as Record<ShapeId, SVGGElement>;
  private guides = {} as Record<ShapeId, SVGCircleElement>;
  private pools = {} as Record<ShapeId, Vis[]>;
  private pending = {} as Record<ShapeId, number>;
  private removeMode: 'absorb' | 'dissolve' = 'absorb';
  private fxLayer: SVGGElement;
  private arcs: { track: SVGCircleElement; arc: SVGCircleElement }[] = [];
  private arcLayer: SVGGElement;
  private buildOutline: { shape: ShapeId | null; el: SVGElement | null; g: SVGGElement };
  private halo: SVGCircleElement;
  private core: SVGCircleElement;
  private hint: SVGTextElement;
  private flights: Flight[] = [];
  private fx: Fx[] = [];
  private lastT = 0;
  private sparkBump = -10;

  constructor(
    root: SVGSVGElement,
    private game: Game,
    private synth: Synth,
  ) {
    root.setAttribute('viewBox', '-500 -400 1000 800');
    root.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    const defs = svg('defs', {}, root);
    const f = svg('filter', { id: 'glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
    svg('feGaussianBlur', { stdDeviation: 3.2, result: 'b' }, f);
    const m = svg('feMerge', {}, f);
    svg('feMergeNode', { in: 'b' }, m);
    svg('feMergeNode', { in: 'SourceGraphic' }, m);

    const grad = svg('radialGradient', { id: 'vignette' }, defs);
    svg('stop', { offset: '0%', 'stop-color': '#121626', 'stop-opacity': 1 }, grad);
    svg('stop', { offset: '100%', 'stop-color': '#07080c', 'stop-opacity': 0 }, grad);
    svg('circle', { r: 420, fill: 'url(#vignette)' }, root);

    const guideLayer = svg('g', { class: 'guides' }, root);
    for (const id of SHAPE_IDS) {
      this.guides[id] = svg(
        'circle',
        { r: SHAPES[id].ring, fill: 'none', stroke: SHAPES[id].color, class: 'guide' },
        guideLayer,
      );
    }

    // Dots at the back, inner (higher-tier) shapes on top.
    for (const id of SHAPE_IDS) {
      this.layers[id] = svg('g', { filter: 'url(#glow)', class: `layer layer-${id}` }, root);
      this.pools[id] = [];
      this.pending[id] = 0;
    }

    // Center: build progress + spark
    const center = svg('g', { class: 'center' }, root);
    this.arcLayer = svg('g', { transform: 'rotate(-90)' }, center);
    const bo = svg('g', { filter: 'url(#glow)', class: 'build-outline' }, center);
    this.buildOutline = { shape: null, el: null, g: bo };

    this.halo = svg('circle', { r: 20, fill: 'none', stroke: '#e8f4ff', 'stroke-width': 1, opacity: 0.4 }, center);
    this.core = svg('circle', { r: 9, fill: '#e8f4ff', filter: 'url(#glow)' }, center);
    const hit = svg('circle', { r: 44, fill: 'transparent', class: 'spark-hit' }, center);
    hit.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.game.spark();
      this.synth.spark();
      this.sparkBump = this.lastT;
      this.ring(0, 0, 12, 70, '#e8f4ff', 0.7);
    });
    this.hint = svg('text', { y: 82, 'text-anchor': 'middle', class: 'stage-hint' }, center);
    this.hint.textContent = 'touch the point';

    this.fxLayer = svg('g', { filter: 'url(#glow)', class: 'fx' }, root);

    game.events.on('buildStart', (e) => {
      for (const [k, n] of Object.entries(e.consumed) as [ShapeId, number][]) this.pending[k] += n;
    });
    game.events.on('buildComplete', (e) => {
      this.ring(0, 0, 20, 140, SHAPES[e.shape].color, 0.9);
    });
    game.events.on('sell', () => {
      this.removeMode = 'dissolve';
    });
  }

  frame(t: number): void {
    const dt = Math.min(0.1, t - this.lastT || 0.016);
    this.lastT = t;
    const s = this.game.state;

    for (const id of SHAPE_IDS) {
      this.guides[id].classList.toggle('on', !!s.revealed[id] || s.shapes[id] >= 1);
      this.sync(id, t);
      this.place(id, t, dt);
    }
    this.removeMode = 'absorb';

    this.updateCenter(t);
    this.updateFlights(t);
    this.updateFx(t);
  }

  // ───────────── instance pool ─────────────

  private sync(id: ShapeId, t: number): void {
    const want = Math.min(Math.floor(this.game.state.shapes[id]), SHAPES[id].displayCap);
    const pool = this.pools[id];
    let removed = 0;

    while (pool.length > want) {
      const v = pool.pop()!;
      this.retire(v, t, this.removeMode);
      removed++;
    }
    while (pool.length < want) {
      pool.push(this.spawn(id, t, pool.length, want));
    }

    // Consumption that didn't change visible count (count above cap): ghost flights.
    this.pending[id] = Math.max(0, this.pending[id] - removed);
    if (this.pending[id] > 0 && pool.length) {
      const n = Math.min(this.pending[id], 4);
      for (let i = 0; i < n; i++) {
        const src = pool[Math.floor(Math.random() * pool.length)];
        const ghost = src.g.cloneNode(true) as SVGGElement;
        this.fxLayer.appendChild(ghost);
        this.flights.push({ g: ghost, from: { x: src.x, y: src.y }, rot: src.rot, start: t, dur: 0.7, mode: 'absorb' });
      }
    }
    this.pending[id] = 0;
  }

  private spawn(id: ShapeId, t: number, index: number, total: number): Vis {
    const g = drawShape(id, SIZE[id], this.layers[id]);
    svg('circle', { r: id === 'dot' ? 12 : SIZE[id] + 6, fill: 'transparent' }, g);
    const v: Vis = {
      id,
      g,
      seed: {
        a: Math.random() * TAU,
        r: Math.random(),
        p: Math.random() * TAU,
        dir: Math.random() < 0.5 ? -1 : 1,
        sp: 0.5 + Math.random(),
      },
      born: t,
      slot: index / Math.max(1, total),
      x: 0,
      y: 0,
      rot: 0,
      lastTap: -10,
    };
    g.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.onTap(v);
    });
    return v;
  }

  private retire(v: Vis, t: number, mode: 'absorb' | 'dissolve'): void {
    this.fxLayer.appendChild(v.g);
    this.flights.push({ g: v.g, from: { x: v.x, y: v.y }, rot: v.rot, start: t, dur: mode === 'absorb' ? 0.7 : 0.8, mode });
  }

  private onTap(v: Vis): void {
    const t = this.lastT;
    if (t - v.lastTap < 0.3) return;
    v.lastTap = t;
    const gain = this.game.tap(v.id);
    this.synth.note(SHAPES[v.id].tier);
    this.ring(v.x, v.y, 6, 46, SHAPES[v.id].color, 0.8);
    this.text(v.x, v.y - 14, `+${fmt(gain)}`, SHAPES[v.id].color);
  }

  // ───────────── motion ─────────────

  private place(id: ShapeId, t: number, dt: number): void {
    const pool = this.pools[id];
    const n = pool.length;
    const ring = SHAPES[id].ring;
    pool.forEach((v, i) => {
      v.slot = lerp(v.slot, i / Math.max(1, n), Math.min(1, dt * 2.5));
      const { a, r, p, dir, sp } = v.seed;
      let x = 0;
      let y = 0;
      let rot = 0;
      let opacity = 1;
      switch (id) {
        case 'dot': {
          const ang = a + t * 0.04 * dir * sp;
          const rad = ring + (r - 0.5) * 110 + Math.sin(t * 0.6 * sp + p) * 10;
          x = Math.cos(ang) * rad;
          y = Math.sin(ang) * rad * 0.92;
          opacity = 0.55 + 0.45 * Math.sin(t * 1.7 * sp + p);
          break;
        }
        case 'line': {
          const ang = v.slot * TAU + t * 0.05;
          x = Math.cos(ang) * ring;
          y = Math.sin(ang) * ring;
          rot = (ang * 180) / Math.PI + 90 + Math.sin(t * 0.8 + p) * 25;
          break;
        }
        case 'triangle': {
          const ang = v.slot * TAU - t * 0.06;
          x = Math.cos(ang) * ring;
          y = Math.sin(ang) * ring;
          rot = t * 18 * dir + (p * 180) / Math.PI;
          break;
        }
        case 'square': {
          const ang = v.slot * TAU + t * 0.08;
          x = Math.cos(ang) * ring;
          y = Math.sin(ang) * ring;
          rot = -t * 14 + (p * 180) / Math.PI;
          break;
        }
      }
      const k = easeOut(clamp01((t - v.born) / 0.9));
      const bump = 1 + 0.45 * Math.exp(-(t - v.lastTap) * 7);
      v.x = lerp(0, x, k);
      v.y = lerp(0, y, k);
      v.rot = rot;
      const scale = (0.2 + 0.8 * k) * bump;
      v.g.setAttribute('transform', `translate(${v.x.toFixed(1)} ${v.y.toFixed(1)}) rotate(${rot.toFixed(1)}) scale(${scale.toFixed(3)})`);
      v.g.setAttribute('opacity', opacity.toFixed(2));
    });
  }

  private updateCenter(t: number): void {
    const s = this.game.state;
    // Spark
    const bump = Math.exp(-(t - this.sparkBump) * 6);
    const pulse = 1 + Math.sin(t * 2.2) * 0.08;
    this.core.setAttribute('r', (9 * pulse + bump * 5).toFixed(2));
    this.halo.setAttribute('r', (20 + Math.sin(t * 2.2) * 3 + bump * 10).toFixed(2));
    this.halo.setAttribute('opacity', (0.25 + 0.15 * Math.sin(t * 2.2)).toFixed(2));
    this.hint.classList.toggle('gone', s.stats.clicks >= 3);

    // Build arcs
    while (this.arcs.length < s.slots.length) {
      const r = 54 + this.arcs.length * 9;
      const track = svg('circle', { r, fill: 'none', class: 'arc-track', pathLength: 100 }, this.arcLayer);
      const arc = svg(
        'circle',
        { r, fill: 'none', class: 'arc', pathLength: 100, 'stroke-dasharray': 100, 'stroke-dashoffset': 100 },
        this.arcLayer,
      );
      this.arcs.push({ track, arc });
    }
    const showBuild = !!s.revealed.line;
    s.slots.forEach((slot, i) => {
      const { track, arc } = this.arcs[i];
      track.classList.toggle('on', showBuild);
      const job = slot.job;
      const p = job ? clamp01(job.elapsed / job.duration) : 0;
      arc.setAttribute('stroke-dashoffset', (100 * (1 - p)).toFixed(2));
      arc.setAttribute('stroke', job ? SHAPES[job.shape].color : 'transparent');
    });

    // Outline of the shape being built in slot 0 draws itself
    const job = s.slots.find((sl) => sl.job)?.job ?? null;
    const bo = this.buildOutline;
    if ((job?.shape ?? null) !== bo.shape) {
      bo.el?.remove();
      bo.el = null;
      bo.shape = job?.shape ?? null;
      if (job) {
        const el = outline(job.shape, 34, bo.g);
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', SHAPES[job.shape].color);
        el.setAttribute('stroke-width', '1.5');
        el.setAttribute('pathLength', '100');
        el.setAttribute('stroke-dasharray', '100');
        bo.el = el;
      }
    }
    if (job && bo.el) {
      const p = clamp01(job.elapsed / job.duration);
      bo.el.setAttribute('stroke-dashoffset', (100 * (1 - p)).toFixed(2));
      bo.g.setAttribute('transform', `rotate(${(t * 20).toFixed(1)})`);
    }
  }

  private updateFlights(t: number): void {
    this.flights = this.flights.filter((f) => {
      const k = clamp01((t - f.start) / f.dur);
      if (f.mode === 'absorb') {
        const e = easeIn(k);
        const x = lerp(f.from.x, 0, e);
        const y = lerp(f.from.y, 0, e);
        f.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(f.rot + k * 180).toFixed(1)}) scale(${lerp(1, 0.3, e).toFixed(3)})`);
        f.g.setAttribute('opacity', (1 - k * k).toFixed(2));
      } else {
        f.g.setAttribute('transform', `translate(${f.from.x.toFixed(1)} ${f.from.y.toFixed(1)}) rotate(${f.rot.toFixed(1)}) scale(${(1 + 1.4 * easeOut(k)).toFixed(3)})`);
        f.g.setAttribute('opacity', (1 - k).toFixed(2));
      }
      if (k >= 1) {
        f.g.remove();
        return false;
      }
      return true;
    });
  }

  // ───────────── effects ─────────────

  private ring(x: number, y: number, r0: number, r1: number, color: string, dur: number): void {
    const el = svg('circle', { cx: x, cy: y, r: r0, fill: 'none', stroke: color, 'stroke-width': 1.2 }, this.fxLayer);
    this.fx.push({ el, start: this.lastT, dur, kind: 'ring', x, y, r0, r1 });
  }

  private text(x: number, y: number, str: string, color: string): void {
    const el = svg('text', { x, y, fill: hexA(color, 1), 'text-anchor': 'middle', class: 'float-text' }, this.fxLayer);
    el.textContent = str;
    this.fx.push({ el, start: this.lastT, dur: 0.9, kind: 'text', x, y, r0: 0, r1: 0 });
  }

  private updateFx(t: number): void {
    this.fx = this.fx.filter((f) => {
      const k = clamp01((t - f.start) / f.dur);
      if (f.kind === 'ring') {
        f.el.setAttribute('r', lerp(f.r0, f.r1, easeOut(k)).toFixed(1));
        f.el.setAttribute('opacity', ((1 - k) * 0.8).toFixed(2));
      } else {
        f.el.setAttribute('y', (f.y - 28 * easeOut(k)).toFixed(1));
        f.el.setAttribute('opacity', (1 - k).toFixed(2));
      }
      if (k >= 1) {
        f.el.remove();
        return false;
      }
      return true;
    });
  }
}
