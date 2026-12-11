/**
 * The animated SVG stage. It reads game state every frame and keeps a pool of
 * visual instances per shape type (capped). It never mutates game state except
 * through Game actions (spark / tap).
 */
import { SHAPES, SHAPE_IDS, type ShapeId } from '../data/shapes';
import type { Game } from '../core/game';
import type { Synth } from '../audio/synth';
import { fmt } from '../core/format';
import { drawShape, hexA, is3D, outline, svg, update3D } from './geometry';

interface Vec {
  x: number;
  y: number;
}

interface Vis {
  id: ShapeId;
  g: SVGGElement;
  seed: { a: number; r: number; p: number; dir: number; sp: number };
  born: number;
  birth: Birth;
  /** Current visual angle on the orbit (radians, unwrapped). */
  ang: number;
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
  mode: RetireMode;
  /** Opacity at the moment of retirement. */
  o0: number;
  /** absorb: the constructor slot whose point it flies into (-1 = the center). */
  to: number;
}

/**
 * One point per constructor slot. With 0–1 builds running there is a single point at the
 * center; with 2+ it splits into one smaller point per running build (each with its own
 * progress ring and self-drawing outline), and they merge back as builds finish.
 */
interface BuildNode {
  back: SVGGElement;
  front: SVGGElement;
  halo: SVGCircleElement;
  ring: SVGGElement;
  arc: SVGCircleElement;
  core: SVGCircleElement;
  outlineG: SVGGElement;
  outline: SVGElement | null;
  /** Outlines made of many pieces (solids, fractals): segments x1 y1 x2 y2…, drawn by length. */
  segs: number[] | null;
  segLen: number;
  /** Progress the multi-piece outline was last drawn at. */
  drawnP: number;
  shape: ShapeId | null;
  x: number;
  y: number;
  s: number;
  /** Scale the stroke widths were last compensated for. */
  sw: number;
  /** Progress ring + outline presence (0..1). */
  live: number;
  /** Own point presence (0..1): only while split. */
  dot: number;
  p: number;
  /** Seconds since its build ended: it keeps its place briefly, so a quick restart doesn't reshuffle. */
  idle: number;
  visible: boolean;
}

/** emerge = fly out from center (new shape); fadein = appear in place (recycled). */
type Birth = 'emerge' | 'fadein';
/** absorb = fly into center (consumed); dissolve = expand & vanish (sold); fade = quiet fade (recycled). */
type RetireMode = 'absorb' | 'dissolve' | 'fade';

const MAX_ANIM_PER_FRAME = 6;

/** Progress ring radius of a full-size point (scaled down when split). */
const ARC_R = 54;
/** By number of running builds: distance of each point from the center, and its scale. */
const SPLIT_R = [0, 0, 50, 56, 62, 68, 72];
const SPLIT_S = [1, 1, 0.78, 0.66, 0.58, 0.52, 0.48];
/** A finished build holds its place this long before the points regroup. */
const HOLD = 0.4;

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

/** Orbits are slightly elliptical to use the wide stage. */
const STRETCH_X = 1.12;
const STRETCH_Y = 0.86;
const TAU = Math.PI * 2;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const easeIn = (k: number) => k * k * k;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export class Stage {
  private layers = {} as Record<ShapeId, SVGGElement>;
  private pools = {} as Record<ShapeId, Vis[]>;
  private counts = {} as Record<ShapeId, number>;
  private shimmer = {} as Record<ShapeId, number>;
  private removeMode: RetireMode = 'absorb';
  private fxLayer: SVGGElement;
  private nodes: BuildNode[] = [];
  private nodeBack: SVGGElement;
  private nodeFront: SVGGElement;
  private baseTrack: SVGCircleElement;
  private baseTrackG: SVGGElement;
  private baseO = 1;
  private splitN = -1;
  private hit: SVGCircleElement;
  /** Slot of the build that just started: consumed shapes fly into its point. */
  private absorbSlot = -1;
  private halo: SVGCircleElement;
  private core: SVGCircleElement;
  private hint: SVGTextElement;
  private flights: Flight[] = [];
  private fx: Fx[] = [];
  private lastT = 0;
  private glowGroup: SVGGElement;
  private glowOn = true;
  private sparkBump = -10;
  /** Which point the last tap hit (-1 = the center point). */
  private sparkSlot = -1;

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
    // The stage glow runs as ONE blur pass over a fixed region (the viewBox).
    // A filter per shape layer meant ~15 full-stage blurs every frame, which
    // was the main reason laptops ran hot.
    const fs = svg(
      'filter',
      { id: 'glow-stage', filterUnits: 'userSpaceOnUse', x: -500, y: -400, width: 1000, height: 800 },
      defs,
    );
    svg('feGaussianBlur', { stdDeviation: 3.2, result: 'b' }, fs);
    const ms = svg('feMerge', {}, fs);
    svg('feMergeNode', { in: 'b' }, ms);
    svg('feMergeNode', { in: 'SourceGraphic' }, ms);

    const grad = svg('radialGradient', { id: 'vignette' }, defs);
    svg('stop', { offset: '0%', 'stop-color': '#121626', 'stop-opacity': 1 }, grad);
    svg('stop', { offset: '100%', 'stop-color': '#07080c', 'stop-opacity': 0 }, grad);
    svg('circle', { r: 420, fill: 'url(#vignette)' }, root);

    // Dots at the back, inner (higher-tier) shapes on top. Retiring shapes and
    // effects live in the same glowing group, so the whole stage is one filter pass.
    this.glowGroup = svg('g', { filter: 'url(#glow-stage)', class: 'stage-glow' }, root);
    for (const id of SHAPE_IDS) {
      this.layers[id] = svg('g', { class: `layer layer-${id}` }, this.glowGroup);
      this.pools[id] = [];
      this.counts[id] = -1;
      this.shimmer[id] = 1;
    }

    // Center: the point (spark) and build progress, split per running build (see BuildNode).
    const center = svg('g', { class: 'center' }, root);
    // Glowing center pieces sit in the shared glow group (above the shapes).
    this.nodeFront = svg('g', { class: 'center-glow' }, this.glowGroup);
    this.baseTrackG = svg('g', {}, center);
    this.baseTrack = svg('circle', { r: ARC_R, fill: 'none', class: 'arc-track' }, this.baseTrackG);
    this.nodeBack = svg('g', {}, center);

    this.halo = svg('circle', { r: 20, fill: 'none', stroke: '#e8f4ff', 'stroke-width': 1, opacity: 0.4 }, center);
    this.core = svg('circle', { r: 9, fill: '#e8f4ff' }, this.nodeFront);
    this.hit = svg('circle', { r: 44, fill: 'transparent', class: 'spark-hit' }, center);
    this.hit.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.game.spark();
      this.synth.spark();
      this.sparkBump = this.lastT;
      // Ring from the point that was touched (once split, there are several).
      const at = this.nearestPoint(e);
      this.sparkSlot = at.slot;
      this.ring(at.x, at.y, 12 * at.s, 70 * at.s, '#e8f4ff', 0.7);
    });
    this.hint = svg('text', { y: 82, 'text-anchor': 'middle', class: 'stage-hint' }, center);
    this.hint.textContent = 'touch the point';

    this.fxLayer = svg('g', { class: 'fx' }, this.glowGroup);

    game.events.on('buildComplete', (e) => {
      const nd = this.nodes[e.slot];
      const s = nd ? nd.s : 1;
      this.ring(nd?.x ?? 0, nd?.y ?? 0, 20 * s, 140 * s, SHAPES[e.shape].color, 0.9);
    });
    game.events.on('buildStart', (e) => {
      this.absorbSlot = e.slot;
    });
    // A solved quest: three slow golden waves from the center.
    game.events.on('questDone', () => {
      for (let i = 0; i < 3; i++) this.ring(0, 0, 14, 210 + i * 60, '#ffd58a', 1.5 + i * 0.2, i * 0.18, 1.6 - i * 0.3);
    });
    game.events.on('sell', () => {
      this.removeMode = 'dissolve';
    });
  }

  /** Power saver drops the glow filter (the most expensive thing we draw). */
  setGlow(on: boolean): void {
    if (on === this.glowOn) return;
    this.glowOn = on;
    if (on) this.glowGroup.setAttribute('filter', 'url(#glow-stage)');
    else this.glowGroup.removeAttribute('filter');
  }

  frame(t: number): void {
    const dt = Math.min(0.1, t - this.lastT || 0.016);
    this.lastT = t;

    for (const id of SHAPE_IDS) {
      this.sync(id, t, dt);
      this.place(id, t);
    }
    this.removeMode = 'absorb';
    this.absorbSlot = -1;

    this.updateCenter(t, dt);
    this.updateFlights(t);
    this.updateFx(t);
  }

  // ───────────── instance pool ─────────────
  //
  // Only up to `displayCap` instances are drawn. Beyond that, visuals are
  // *recycled*: a new arrival still emerges from the center while an old one
  // fades out, and consumed shapes still fly inward while replacements fade in.
  // A slow "shimmer" keeps swapping instances so a large crowd feels alive.

  private sync(id: ShapeId, t: number, dt: number): void {
    const count = Math.floor(this.game.state.shapes[id]);
    const cap = SHAPES[id].displayCap;
    const want = Math.min(count, cap);
    const pool = this.pools[id];
    const prev = this.counts[id];
    this.counts[id] = count;

    if (prev < 0) {
      // First frame (e.g. after load): fade everything in, in place.
      while (pool.length < want) pool.push(this.spawn(id, t, 'fadein'));
      return;
    }

    const delta = count - prev;
    if (delta > 0) {
      // Arrivals: always animate (up to a few per frame), recycling if at cap.
      const births = Math.min(delta, MAX_ANIM_PER_FRAME);
      for (let i = 0; i < births; i++) {
        if (pool.length >= want) this.retireAt(id, this.oldestIndex(pool), t, 'fade');
        pool.push(this.spawn(id, t, 'emerge'));
      }
    } else if (delta < 0) {
      // Departures: animate with the current mode (absorbed by a build, or dissolved by selling).
      const deaths = Math.min(-delta, MAX_ANIM_PER_FRAME, pool.length);
      for (let i = 0; i < deaths; i++) {
        this.retireAt(id, Math.floor(Math.random() * pool.length), t, this.removeMode);
      }
    }

    // Reconcile to target count.
    while (pool.length > want) this.retireAt(id, Math.floor(Math.random() * pool.length), t, 'fade');
    while (pool.length < want) pool.push(this.spawn(id, t, delta > 0 ? 'emerge' : 'fadein'));

    // Shimmer: when there are more than we draw, slowly swap instances.
    if (count > cap) {
      this.shimmer[id] -= dt;
      if (this.shimmer[id] <= 0) {
        // More surplus → faster swapping (bounded).
        const surplus = Math.min(4, count / cap);
        this.shimmer[id] = (0.5 + Math.random() * 1.2) / surplus;
        this.retireAt(id, Math.floor(Math.random() * pool.length), t, 'fade');
        pool.push(this.spawn(id, t, 'fadein'));
      }
    }
  }

  /** Middle of the largest angular gap among current instances (with jitter). */
  private emptiestAngle(pool: Vis[]): number {
    if (pool.length < 2) return Math.random() * TAU;
    const angs = pool.map((v) => ((v.ang % TAU) + TAU) % TAU).sort((x, y) => x - y);
    let best = 0;
    let bestGap = -1;
    for (let i = 0; i < angs.length; i++) {
      const next = i + 1 < angs.length ? angs[i + 1] : angs[0] + TAU;
      const gap = next - angs[i];
      if (gap > bestGap) {
        bestGap = gap;
        best = angs[i];
      }
    }
    return best + bestGap * (0.5 + (Math.random() - 0.5) * 0.4);
  }

  private oldestIndex(pool: Vis[]): number {
    let idx = 0;
    for (let i = 1; i < pool.length; i++) if (pool[i].born < pool[idx].born) idx = i;
    return idx;
  }

  private spawn(id: ShapeId, t: number, birth: Birth): Vis {
    const size = SHAPES[id].size;
    const g = drawShape(id, size, this.layers[id]);
    svg('circle', { r: id === 'dot' ? 12 : size + 6, fill: 'transparent' }, g);
    g.setAttribute('opacity', '0');
    const dir = Math.random() < 0.5 ? -1 : 1;
    const sp = 0.8 + Math.random() * 0.4;
    // Place the newcomer in the emptiest part of the orbit, then solve for the
    // phase offset so it appears exactly there right now.
    const theta = this.emptiestAngle(this.pools[id]);
    const a = theta - t * SHAPES[id].orbitSpeed * sp * (id === 'dot' ? dir : 1);
    const v: Vis = {
      id,
      g,
      seed: { a, r: Math.random(), p: Math.random() * TAU, dir, sp },
      ang: theta,
      born: t,
      birth,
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

  private retireAt(id: ShapeId, index: number, t: number, mode: RetireMode): void {
    const [v] = this.pools[id].splice(index, 1);
    if (!v) return;
    this.fxLayer.appendChild(v.g);
    const dur = mode === 'absorb' ? 0.7 : mode === 'dissolve' ? 0.8 : 1.2;
    const o0 = parseFloat(v.g.getAttribute('opacity') ?? '1') || 0;
    this.flights.push({ g: v.g, from: { x: v.x, y: v.y }, rot: v.rot, start: t, dur, mode, o0, to: this.absorbSlot });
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
  //
  // Each instance has its own radius inside the shape's orbit band, its own
  // speed and a gentle radial wobble, so crowds drift organically instead of
  // forming a perfect ring.

  private place(id: ShapeId, t: number): void {
    const def = SHAPES[id];
    const [r0, r1] = def.orbit;
    for (const v of this.pools[id]) {
      const { a, r, p, dir, sp } = v.seed;
      const rad = lerp(r0, r1, r) + Math.sin(t * 0.45 * sp + p) * 8;
      // Dots drift both ways; other shapes share a flow direction with varied speed.
      const ang = a + t * def.orbitSpeed * sp * (id === 'dot' ? dir : 1);
      v.ang = ang;
      const x = Math.cos(ang) * rad * STRETCH_X;
      const y = Math.sin(ang) * rad * STRETCH_Y;
      let rot = 0;
      let opacity = 1;
      switch (id) {
        case 'dot':
          opacity = 0.55 + 0.45 * Math.sin(t * 1.7 * sp + p);
          break;
        case 'line':
          rot = (ang * 180) / Math.PI + 90 + Math.sin(t * 0.7 * sp + p) * 35;
          break;
        case 'triangle':
          rot = t * 18 * dir * sp + (p * 180) / Math.PI;
          break;
        case 'circle':
          // the radius sweeps like a clock hand
          rot = t * 40 * sp * dir + (p * 180) / Math.PI;
          break;
        default:
          if (is3D(id)) {
            // Tumble in 3D instead of spinning flat.
            update3D(v.g, id, def.size, t * 0.35 * sp + p, t * 0.5 * dir * sp + p * 2);
          } else {
            // Polygons: slower spin for more sides.
            rot = ((t * 60 * dir * sp) / def.tier + (p * 180) / Math.PI) % 360;
          }
      }

      const age = t - v.born;
      const bump = 1 + 0.45 * Math.exp(-(t - v.lastTap) * 7);
      let scale = bump;
      if (v.birth === 'emerge') {
        // Fly out from the center.
        const k = easeOut(clamp01(age / 0.9));
        v.x = lerp(0, x, k);
        v.y = lerp(0, y, k);
        scale *= 0.2 + 0.8 * k;
      } else {
        // Fade in where it is.
        const k = easeOut(clamp01(age / 1.4));
        v.x = x;
        v.y = y;
        scale *= 0.7 + 0.3 * k;
        opacity *= k;
      }
      v.rot = rot;
      v.g.setAttribute('transform', `translate(${v.x.toFixed(1)} ${v.y.toFixed(1)}) rotate(${rot.toFixed(1)}) scale(${scale.toFixed(3)})`);
      v.g.setAttribute('opacity', opacity.toFixed(2));
    }
  }

  private updateCenter(t: number, dt: number): void {
    const s = this.game.state;
    const ease = 1 - Math.exp(-dt * 7);
    const wave = Math.sin(t * 2.2);
    const pulse = 1 + wave * 0.08;
    const bump = Math.exp(-(t - this.sparkBump) * 6);
    while (this.nodes.length < s.slots.length) this.nodes.push(this.makeNode());

    // Builds that count for the layout (a just-finished one keeps its place for HOLD seconds).
    const placed: number[] = [];
    s.slots.forEach((slot, i) => {
      const nd = this.nodes[i];
      nd.idle = slot.job ? 0 : nd.idle + dt;
      if (slot.job || nd.idle < HOLD) placed.push(i);
    });
    const n = placed.length;
    const split = n >= 2;
    const row = Math.min(n, SPLIT_R.length - 1);
    const rad = split ? SPLIT_R[row] : 0;
    const sc = split ? SPLIT_S[row] : 1;
    this.hint.classList.toggle('gone', s.stats.clicks >= 3 || split);
    if (n !== this.splitN) {
      this.splitN = n;
      // The touch area grows to cover all the points.
      this.hit.setAttribute('r', String(split ? Math.round(rad + ARC_R * sc * 0.8) : 44));
    }

    // The single center point: shown while not split.
    this.baseO += ((split ? 0 : 1) - this.baseO) * ease;
    const bb = this.sparkSlot < 0 ? bump : 0;
    this.core.setAttribute('r', (9 * pulse + bb * 5).toFixed(2));
    this.core.setAttribute('opacity', this.baseO.toFixed(3));
    this.halo.setAttribute('r', (20 + wave * 3 + bb * 10).toFixed(2));
    this.halo.setAttribute('opacity', ((0.25 + 0.15 * wave) * this.baseO).toFixed(3));
    this.baseTrack.classList.toggle('on', !!s.revealed.line);
    this.baseTrackG.setAttribute('opacity', this.baseO.toFixed(3));

    // Two points sit side by side; more go round a small circle starting at the top.
    const start = n === 2 ? Math.PI : -Math.PI / 2;
    s.slots.forEach((slot, i) => {
      const nd = this.nodes[i];
      const job = slot.job;
      const k = placed.indexOf(i);
      let tx = 0;
      let ty = 0;
      if (k >= 0 && split) {
        const a = start + (k * TAU) / n;
        tx = Math.cos(a) * rad;
        ty = Math.sin(a) * rad;
      }
      if (k >= 0) nd.s += (sc - nd.s) * ease;
      nd.x += (tx - nd.x) * ease;
      nd.y += (ty - nd.y) * ease;
      nd.live += ((job ? 1 : 0) - nd.live) * ease;
      nd.dot += ((k >= 0 && split ? 1 : 0) - nd.dot) * ease;

      if (job && job.shape !== nd.shape) this.setNodeShape(nd, job.shape);
      if (job) nd.p = this.game.jobProgress(job);

      const vis = nd.live > 0.01 || nd.dot > 0.01;
      if (vis !== nd.visible) {
        nd.visible = vis;
        nd.back.setAttribute('visibility', vis ? 'visible' : 'hidden');
        nd.front.setAttribute('visibility', vis ? 'visible' : 'hidden');
      }
      if (!vis) return;

      const tr = `translate(${nd.x.toFixed(1)} ${nd.y.toFixed(1)}) scale(${nd.s.toFixed(3)})`;
      nd.back.setAttribute('transform', tr);
      nd.front.setAttribute('transform', tr);
      if (Math.abs(nd.s - nd.sw) > 0.005) {
        // Keep line widths constant on screen as the point shrinks or grows.
        nd.sw = nd.s;
        nd.ring.setAttribute('stroke-width', (2 / nd.s).toFixed(2));
        nd.halo.setAttribute('stroke-width', (1 / nd.s).toFixed(2));
        nd.outline?.setAttribute('stroke-width', (1.5 / nd.s).toFixed(2));
      }
      const nb = this.sparkSlot === i ? bump : 0;
      nd.core.setAttribute('r', (9 * pulse + nb * 5).toFixed(2));
      nd.core.setAttribute('opacity', nd.dot.toFixed(3));
      nd.halo.setAttribute('r', (20 + wave * 3 + nb * 10).toFixed(2));
      nd.halo.setAttribute('opacity', ((0.25 + 0.15 * wave) * nd.dot).toFixed(3));
      nd.ring.setAttribute('opacity', nd.live.toFixed(3));
      nd.arc.setAttribute('stroke-dashoffset', (100 * (1 - nd.p)).toFixed(2));
      nd.outlineG.setAttribute('opacity', nd.live.toFixed(3));
      nd.outlineG.setAttribute('transform', `rotate(${(t * 20 + i * 47).toFixed(1)})`);
      if (nd.segs) this.drawSegments(nd);
      else nd.outline?.setAttribute('stroke-dashoffset', (100 * (1 - nd.p)).toFixed(2));
    });
  }

  private makeNode(): BuildNode {
    const back = svg('g', { visibility: 'hidden' }, this.nodeBack);
    const front = svg('g', { visibility: 'hidden' }, this.nodeFront);
    // Not vector-effect: non-scaling-stroke: with it, browsers measure the dashes in screen
    // units, so a shrunk point's ring and outline looked finished before the build was.
    // Stroke widths are compensated for the scale in updateCenter instead.
    const halo = svg('circle', { r: 20, fill: 'none', stroke: '#e8f4ff', 'stroke-width': 1, opacity: 0 }, back);
    const ring = svg('g', { opacity: 0, class: 'node-ring', 'stroke-width': 2 }, back);
    svg('circle', { r: ARC_R, fill: 'none', class: 'node-track' }, ring);
    const arc = svg(
      'circle',
      { r: ARC_R, fill: 'none', class: 'arc', transform: 'rotate(-90)', pathLength: 100, 'stroke-dasharray': 100, 'stroke-dashoffset': 100 },
      ring,
    );
    const core = svg('circle', { r: 9, fill: '#e8f4ff', opacity: 0 }, front);
    const outlineG = svg('g', { opacity: 0 }, front);
    return { back, front, halo, ring, arc, core, outlineG, outline: null, segs: null, segLen: 0, drawnP: -1, shape: null, x: 0, y: 0, s: 1, sw: 1, live: 0, dot: 0, p: 0, idle: HOLD, visible: false };
  }

  private setNodeShape(nd: BuildNode, shape: ShapeId): void {
    nd.shape = shape;
    nd.outline?.remove();
    const el = outline(shape, 34, nd.outlineG);
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke', SHAPES[shape].color);
    el.setAttribute('stroke-width', (1.5 / nd.s).toFixed(2));
    nd.outline = el;
    nd.drawnP = -1;
    // A dash pattern restarts on every subpath, so a solid's outline (one subpath per edge)
    // drew all its short edges at once and looked finished early. Those are redrawn by
    // length instead; single-piece outlines keep the cheap dash.
    const d = el.tagName === 'path' ? (el.getAttribute('d') ?? '') : '';
    const segs = (d.match(/M/g)?.length ?? 0) > 1 ? pathSegments(d) : null;
    nd.segs = segs;
    nd.segLen = 0;
    if (segs) {
      for (let k = 0; k < segs.length; k += 4) nd.segLen += Math.hypot(segs[k + 2] - segs[k], segs[k + 3] - segs[k + 1]);
    } else {
      el.setAttribute('pathLength', '100');
      el.setAttribute('stroke-dasharray', '100');
    }
    nd.arc.setAttribute('stroke', SHAPES[shape].color);
  }

  /** Draw a multi-piece outline up to its build progress (only when that moved visibly). */
  private drawSegments(nd: BuildNode): void {
    const segs = nd.segs!;
    if (Math.abs(nd.p - nd.drawnP) < 0.004 && !(nd.p >= 1 && nd.drawnP < 1)) return;
    nd.drawnP = nd.p;
    let left = nd.p * nd.segLen;
    let d = '';
    for (let k = 0; k < segs.length && left > 0; k += 4) {
      const [x1, y1, x2, y2] = [segs[k], segs[k + 1], segs[k + 2], segs[k + 3]];
      const len = Math.hypot(x2 - x1, y2 - y1);
      const f = len > left ? left / len : 1;
      d += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${(x1 + (x2 - x1) * f).toFixed(1)} ${(y1 + (y2 - y1) * f).toFixed(1)}`;
      left -= len;
    }
    nd.outline!.setAttribute('d', d);
  }

  /** The visible point closest to a touch, in stage coordinates (only read on tap). */
  private nearestPoint(e: PointerEvent): { x: number; y: number; s: number; slot: number } {
    let best = { x: 0, y: 0, s: 1, slot: -1 };
    if (this.splitN < 2) return best;
    const m = this.hit.getScreenCTM();
    if (!m) return best;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    let bestD = Infinity;
    this.nodes.forEach((nd, i) => {
      if (nd.dot < 0.5) return;
      const d = Math.hypot(pt.x - nd.x, pt.y - nd.y);
      if (d < bestD) {
        bestD = d;
        best = { x: nd.x, y: nd.y, s: nd.s, slot: i };
      }
    });
    return best;
  }

  private updateFlights(t: number): void {
    this.flights = this.flights.filter((f) => {
      const k = clamp01((t - f.start) / f.dur);
      if (f.mode === 'absorb') {
        const e = easeIn(k);
        // Into the point of the constructor that consumed it (it may be moving).
        const nd = f.to >= 0 ? this.nodes[f.to] : undefined;
        const x = lerp(f.from.x, nd?.x ?? 0, e);
        const y = lerp(f.from.y, nd?.y ?? 0, e);
        f.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(f.rot + k * 180).toFixed(1)}) scale(${lerp(1, 0.3, e).toFixed(3)})`);
        f.g.setAttribute('opacity', (1 - k * k).toFixed(2));
      } else if (f.mode === 'dissolve') {
        f.g.setAttribute('transform', `translate(${f.from.x.toFixed(1)} ${f.from.y.toFixed(1)}) rotate(${f.rot.toFixed(1)}) scale(${(1 + 1.4 * easeOut(k)).toFixed(3)})`);
        f.g.setAttribute('opacity', (f.o0 * (1 - k)).toFixed(2));
      } else {
        // fade: quietly vanish in place, drifting slightly outward
        const drift = 1 + 0.04 * k;
        f.g.setAttribute('transform', `translate(${(f.from.x * drift).toFixed(1)} ${(f.from.y * drift).toFixed(1)}) rotate(${f.rot.toFixed(1)}) scale(${(1 - 0.35 * k).toFixed(3)})`);
        f.g.setAttribute('opacity', (f.o0 * (1 - easeOut(k))).toFixed(2));
      }
      if (k >= 1) {
        f.g.remove();
        return false;
      }
      return true;
    });
  }

  // ───────────── effects ─────────────

  private ring(x: number, y: number, r0: number, r1: number, color: string, dur: number, delay = 0, width = 1.2): void {
    const el = svg('circle', { cx: x, cy: y, r: r0, fill: 'none', stroke: color, 'stroke-width': width, opacity: 0 }, this.fxLayer);
    this.fx.push({ el, start: this.lastT + delay, dur, kind: 'ring', x, y, r0, r1 });
  }

  private text(x: number, y: number, str: string, color: string): void {
    const el = svg('text', { x, y, fill: hexA(color, 1), 'text-anchor': 'middle', class: 'float-text' }, this.fxLayer);
    el.textContent = str;
    this.fx.push({ el, start: this.lastT, dur: 0.9, kind: 'text', x, y, r0: 0, r1: 0 });
  }

  private updateFx(t: number): void {
    this.fx = this.fx.filter((f) => {
      if (t < f.start) return true; // delayed: still invisible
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

/** Straight segments (x1 y1 x2 y2…) of a path that uses only M, L and Z (all our outlines). */
function pathSegments(d: string): number[] {
  const tok = d.match(/[MLZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
  const out: number[] = [];
  let cmd = 'M';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < tok.length; ) {
    const t = tok[i];
    if (t === 'Z' || t === 'z') {
      if (cx !== sx || cy !== sy) out.push(cx, cy, sx, sy);
      cx = sx;
      cy = sy;
      i++;
      continue;
    }
    if (t === 'M' || t === 'L') {
      cmd = t;
      i++;
      continue;
    }
    const x = parseFloat(tok[i]);
    const y = parseFloat(tok[i + 1]);
    i += 2;
    if (cmd === 'M') {
      cx = sx = x;
      cy = sy = y;
      cmd = 'L'; // extra pairs after M are line-tos
    } else {
      out.push(cx, cy, x, y);
      cx = x;
      cy = y;
    }
  }
  return out;
}
