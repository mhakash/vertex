/**
 * The Lattice — skill tree view (full-screen overlay).
 *
 * Camera: drag (mouse or touch) to pan, pinch to zoom on touch; WASD / arrow keys also pan smoothly,
 * the wheel zooms toward the cursor, Space recenters.
 * The detail card is anchored next to the selected node and follows it.
 */
import { BRANCHES, LATTICE_LAYOUT, MAX_RING, SKILLS, SKILL_MAP, discoveryOf, type SkillNode } from '../data/skills';
import { SHAPES, SHAPE_IDS, type ShapeId } from '../data/shapes';
import * as sk from '../core/skills';
import { fmt, fmtInt, fmtTime } from '../core/format';
import type { Game } from '../core/game';
import { drawShape, iconSvg, outline, pathSegments, segmentsLength, segmentsUpTo, svg } from '../render/geometry';
import { glyph, h, setText } from './dom';

const RING = LATTICE_LAYOUT.ringSpacing; // px between rings
const LANE = LATTICE_LAYOUT.laneSpacing; // arc px per lane unit
const TAU = Math.PI * 2;

/** Camera tuning (screen px; independent of zoom). */
const CAM = {
  keySpeed: 420, // px/s with WASD / arrows (constant once moving; diagonals aren't faster)
  keyRamp: 0.08, // s to reach full speed, and to stop after release — short, so it never feels floaty
  smooth: 12, // higher = snappier easing toward the target
  minZoom: 0.3,
  maxZoom: 2.5,
};
const PAN_KEYS: Record<string, [number, number]> = {
  w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1],
  a: [1, 0], arrowleft: [1, 0], d: [-1, 0], arrowright: [-1, 0],
};
/** A mouse/trackpad (has a keyboard) rather than touch. */
const finePointer = () => window.matchMedia('(pointer: fine)').matches;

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
  /** Research animation: a progress ring, a turning scaffold, and the icon's outline drawing itself. */
  progress: SVGCircleElement;
  scaffold: SVGCircleElement;
  build: SVGElement | null;
  /** Multi-piece outlines (solids, fractals): segments drawn by length, as on the stage. */
  buildSegs: number[] | null;
  buildLen: number;
  /** Progress the multi-piece outline was last drawn at. */
  buildP: number;
  x: number;
  y: number;
}

function nodePos(n: SkillNode): { x: number; y: number } {
  const rad = n.ring * RING;
  const a = ((n.angle ?? BRANCHES[n.branch].angle) * Math.PI) / 180 + (n.lane * LANE) / rad;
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
  /** Full-overlay input surface; the camera moves `world` inside it. */
  private pan: HTMLElement;
  /**
   * The whole tree at world scale, in its own GPU layer. The camera is a CSS transform on
   * this layer, so panning/zooming moves already-drawn pixels instead of repainting the SVG
   * (on iPad, a repaint of the full tree took long enough to drop to single-digit fps).
   */
  private world: HTMLElement;
  private svgEl: SVGSVGElement;
  private viewport: SVGGElement;
  /**
   * Zoom baked into the SVG's own size. The layer is drawn at this scale; the CSS transform only
   * adds the difference while a zoom eases. Keeps the layer as small as what's shown (memory on
   * 2 GB iPads) and sharp after zooming in.
   */
  private rasterK = 1;
  private worldW: number;
  private views = new Map<string, NodeView>();
  private selected: string | null = null;
  /** Camera actually shown, and where it is easing to. */
  private view = { x: 0, y: 0, k: 1 };
  private target = { x: 0, y: 0, k: 1 };
  private keys = new Set<string>();
  /** Two fingers are down: the camera follows them directly; hold the sharpening repaint. */
  private pinching = false;
  /** Current key-pan velocity (px/s); eases toward the held direction over CAM.keyRamp. */
  private keyVel = { x: 0, y: 0 };
  private raf = 0;
  private lastT = 0;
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
    time: HTMLElement;
    bar: HTMLElement;
  };
  private costKey = '';
  /**
   * Overlay size, cached: reading layout every frame (getBoundingClientRect, offsetWidth)
   * forces a synchronous layout whenever anything changed, which iPad Safari pays dearly for.
   */
  private box = new DOMRect();
  private cardSize = { w: 300, h: 0 };
  private fxLayer!: SVGGElement;
  private fx: { el: SVGCircleElement; start: number; dur: number; r0: number; r1: number }[] = [];
  isOpen = false;

  constructor(private game: Game) {
    this.el = h('div', { attrs: { id: 'lattice' } });
    this.el.hidden = true;
    document.getElementById('app')!.append(this.el);

    const head = h('div', { class: 'lattice-head' }, [
      h('div', { class: 'lattice-title', text: 'The Lattice' }),
      h('div', {
        class: 'lattice-hint',
        text: finePointer()
          ? 'drag or WASD / arrows to move · scroll to zoom · Space to recenter · L / Esc to close'
          : 'drag to move · pinch to zoom · tap a node for details',
      }),
    ]);
    const close = h('button', { class: 'icon-btn lattice-close', text: '✕', title: 'Close (Esc)' });
    close.addEventListener('click', () => this.close());
    head.append(close);

    const W = Math.ceil(2 * RING * (MAX_RING + 1.3)); // outer ring + branch labels
    this.svgEl = svg('svg', { class: 'lattice-svg', viewBox: `${-W / 2} ${-W / 2} ${W} ${W}` });
    this.viewport = svg('g', {}, this.svgEl);
    this.world = h('div', { class: 'lattice-world' }, [this.svgEl as unknown as HTMLElement]);
    this.worldW = W;
    this.setRaster(1);
    this.pan = h('div', { class: 'lattice-pan' }, [this.world]);
    this.buildTree();
    this.buildDetail();
    this.el.append(this.pan, head, this.detail.root);
    this.bindInput();
    new ResizeObserver(([e]) => {
      const b = e.borderBoxSize?.[0];
      this.cardSize = b ? { w: b.inlineSize, h: b.blockSize } : { w: this.detail.root.offsetWidth, h: this.detail.root.offsetHeight };
    }).observe(this.detail.root);

    game.events.on('skill', (e) => {
      const v = this.views.get(e.id);
      if (!v) return;
      v.g.classList.remove('just');
      void v.g.getBoundingClientRect();
      v.g.classList.add('just');
      if (this.isOpen) this.burst(v);
    });

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if ((k === 'l') && this.game.state.revealed.lattice) return this.toggle();
      if (!this.isOpen) return;
      if (k === 'escape') {
        // Like a game menu: first deselect, then close.
        if (this.selected) this.select(null);
        else this.close();
      } else if (PAN_KEYS[k]) {
        this.keys.add(k);
        e.preventDefault();
      } else if (k === ' ' || k === 'home') {
        this.fit(false);
        e.preventDefault();
      } else if (k === '+' || k === '=' || k === '-' || k === '_') {
        const r = this.box;
        this.zoomAt(r.width / 2, r.height / 2, k === '+' || k === '=' ? 1.25 : 0.8);
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  open(): void {
    this.isOpen = true;
    this.el.hidden = false;
    this.box = this.pan.getBoundingClientRect();
    this.update();
    this.fit(true);
    this.lastT = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  close(): void {
    this.isOpen = false;
    this.el.hidden = true;
    this.keys.clear();
    this.keyVel = { x: 0, y: 0 };
    cancelAnimationFrame(this.raf);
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
    svg('circle', { r: 14, fill: '#e8f4ff', opacity: 0.18 }, origin);
    svg('circle', { r: 9, fill: '#e8f4ff' }, origin);
    const nodeLayer = svg('g', { class: 'lat-nodes' }, this.viewport);
    this.fxLayer = svg('g', { class: 'lat-fx' }, this.viewport);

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
        t.textContent = glyph(n.icon);
      }
      let mystery: SVGTextElement | null = null;
      if (discoveryOf(n)) {
        mystery = svg('text', { class: 'lat-glyph lat-mystery', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
        mystery.textContent = '?';
      }
      const unknown = svg('text', { class: 'lat-unknown', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
      unknown.textContent = '?';

      // Research visuals (hidden until this node is being proven)
      const scaffold = svg('circle', { r: 28, class: 'lat-scaffold' }, g);
      const progress = svg('circle', {
        r: 28, class: 'lat-progress', pathLength: 100, 'stroke-dasharray': 100, 'stroke-dashoffset': 100,
        transform: 'rotate(-90)',
      }, g);
      let build: SVGElement | null = null;
      let buildSegs: number[] | null = null;
      if (isShape(n.icon) && n.icon !== 'dot') {
        build = outline(n.icon, 13, g);
        build.setAttribute('class', 'lat-build');
        // A dash restarts on every subpath, so a solid's edges would all draw at once and
        // finish early: those are redrawn edge by edge instead (see animateResearch).
        const d = build.tagName === 'path' ? (build.getAttribute('d') ?? '') : '';
        if ((d.match(/M/g)?.length ?? 0) > 1) {
          buildSegs = pathSegments(d);
          build.setAttribute('d', '');
        } else {
          build.setAttribute('pathLength', '100');
          build.setAttribute('stroke-dasharray', '100');
          build.setAttribute('stroke-dashoffset', '100');
        }
      }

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
      this.views.set(n.id, {
        node: n, g, pips, level, label, icon, mystery, unknown, edges, x, y, progress, scaffold, build,
        buildSegs, buildLen: buildSegs ? segmentsLength(buildSegs) : 0, buildP: -1,
      });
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
      if (!this.selected) return;
      if (this.game.state.research?.node === this.selected) this.game.cancelResearch();
      else this.game.buySkill(this.selected);
      this.update();
    });
    const time = h('div', { class: 'ld-time' });
    const bar = h('div', { class: 'ld-bar' }, [h('div', { class: 'ld-bar-fill' })]);
    const root = h('div', { class: 'lattice-detail' }, [
      h('div', { class: 'ld-head' }, [icon, h('div', {}, [name, meta])]),
      flavor,
      h('div', { class: 'ld-section', text: 'Effect' }),
      now,
      next,
      h('div', { class: 'ld-section', text: 'Cost' }),
      cost,
      time,
      bar,
      btn,
    ]);
    // Closed with a class (visibility), never display:none: the card keeps its GPU layer,
    // so hiding it needs no layout and no repaint of the tree under it (a long stall on iPad).
    root.classList.add('closed');
    this.detail = { root, icon, name, meta, flavor, now, next, cost, btn, time, bar: bar.firstElementChild as HTMLElement };
  }

  // ───────────────────────── input ─────────────────────────

  private bindInput(): void {
    // Every pointer currently down on the tree (touch can have several).
    const pts = new Map<number, { x: number; y: number }>();
    let down: { id: number; x: number; y: number; vx: number; vy: number } | null = null;
    let moved = false;
    /** Two-finger pinch: start distance, the world point under the start midpoint, start zoom. */
    let pinch: { d0: number; k0: number; wx: number; wy: number } | null = null;

    const two = () => {
      const [a, b] = [...pts.values()];
      const r = this.box;
      return {
        d: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
        // Midpoint relative to the overlay center (the camera's origin).
        mx: (a.x + b.x) / 2 - r.left - r.width / 2,
        my: (a.y + b.y) / 2 - r.top - r.height / 2,
      };
    };
    const startPinch = () => {
      const { d, mx, my } = two();
      const t = this.target;
      pinch = { d0: d, k0: t.k, wx: (mx - t.x) / t.k, wy: (my - t.y) / t.k };
      this.pinching = true;
    };
    /** Resume a one-finger drag from wherever pointer `id` is now (after a pinch). */
    const dragFrom = (id: number) => {
      const p = pts.get(id)!;
      down = { id, x: p.x, y: p.y, vx: this.target.x, vy: this.target.y };
    };

    this.pan.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        this.pan.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone; tracking still works without capture */
      }
      if (pts.size === 1) {
        down = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: this.target.x, vy: this.target.y };
        moved = false;
      } else if (pts.size === 2) {
        // A second finger turns the drag into a pinch; no tap will fire after this.
        moved = true;
        down = null;
        startPinch();
      }
    });
    this.pan.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pinch && pts.size >= 2) {
        const { d, mx, my } = two();
        const k = Math.min(CAM.maxZoom, Math.max(CAM.minZoom, (pinch.k0 * d) / pinch.d0));
        // Keep the world point that started under the fingers under them (zoom + pan together).
        this.target = { x: mx - pinch.wx * k, y: my - pinch.wy * k, k };
        this.view = { ...this.target };
        this.applyView();
        return;
      }
      if (!down || down.id !== e.pointerId) return;
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      if (!moved && Math.hypot(dx, dy) > 4) moved = true;
      if (moved) {
        this.target.x = this.view.x = down.vx + dx;
        this.target.y = this.view.y = down.vy + dy;
        this.applyView();
      }
    });
    const lift = (e: PointerEvent, cancel: boolean) => {
      if (!pts.delete(e.pointerId)) return;
      if (pinch) {
        if (pts.size >= 2) startPinch(); // a third finger lifted: re-anchor on the remaining two
        else {
          pinch = null;
          this.pinching = false;
          if (pts.size === 1) dragFrom(pts.keys().next().value!);
          else down = null;
        }
        return;
      }
      if (!down || down.id !== e.pointerId) return;
      down = null;
      if (moved || cancel) return;
      // A click/tap: find the node under the pointer.
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-node]');
      const id = target?.getAttribute('data-node') ?? null;
      this.select(id && this.views.get(id)?.g.classList.contains('open') ? id : null);
    };
    this.pan.addEventListener('pointerup', (e) => lift(e, false));
    this.pan.addEventListener('pointercancel', (e) => lift(e, true));
    this.pan.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const r = this.box;
        this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    window.addEventListener('resize', () => {
      if (!this.isOpen) return;
      this.box = this.pan.getBoundingClientRect();
      this.applyView();
    });
  }

  /** Zoom the target camera by `factor`, keeping the point under (sx, sy) (svg px) in place. */
  private zoomAt(sx: number, sy: number, factor: number): void {
    const r = this.box;
    const cx = sx - r.width / 2;
    const cy = sy - r.height / 2;
    const t = this.target;
    const k2 = Math.min(CAM.maxZoom, Math.max(CAM.minZoom, t.k * factor));
    const wx = (cx - t.x) / t.k;
    const wy = (cy - t.y) / t.k;
    t.k = k2;
    t.x = cx - wx * k2;
    t.y = cy - wy * k2;
  }

  /** Per-frame camera: key panning, easing toward the target, card placement. */
  private frame(now: number): void {
    if (!this.isOpen) return;
    const dt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;
    const t = this.target;

    // Keys move the camera directly (not via the eased target), so there's no lag on
    // press and no drift after release: a short ramp, then a steady speed.
    let dx = 0;
    let dy = 0;
    for (const k of this.keys) {
      dx += PAN_KEYS[k][0];
      dy += PAN_KEYS[k][1];
    }
    dx = Math.sign(dx); // W + ↑ together isn't double speed
    dy = Math.sign(dy);
    const len = Math.hypot(dx, dy) || 1;
    const kv = this.keyVel;
    const ramp = Math.min(1, dt / CAM.keyRamp);
    kv.x += ((dx / len) * CAM.keySpeed - kv.x) * ramp;
    kv.y += ((dy / len) * CAM.keySpeed - kv.y) * ramp;
    if (Math.abs(kv.x) < 1 && !dx) kv.x = 0;
    if (Math.abs(kv.y) < 1 && !dy) kv.y = 0;
    if (kv.x || kv.y) {
      // Move view and target together so an in-progress zoom/recenter ease isn't disturbed.
      const bx = t.x;
      const by = t.y;
      t.x += kv.x * dt;
      t.y += kv.y * dt;
      this.clampTarget();
      this.view.x += t.x - bx;
      this.view.y += t.y - by;
      this.applyView();
    }

    const a = 1 - Math.exp(-dt * CAM.smooth);
    const v = this.view;
    const settled = Math.abs(t.x - v.x) < 0.1 && Math.abs(t.y - v.y) < 0.1 && Math.abs(t.k - v.k) < 0.0005;
    if (!settled) {
      v.x += (t.x - v.x) * a;
      v.y += (t.y - v.y) * a;
      v.k += (t.k - v.k) * a;
      this.applyView();
    }
    if (settled && !kv.x && !kv.y) this.sharpen();
    this.animateResearch(now / 1000);
    this.placeCard();
    this.raf = requestAnimationFrame((n) => this.frame(n));
  }

  /** Once a zoom has settled, redraw the tree at the new scale (one repaint) so it's sharp. */
  private sharpen(): void {
    // Not mid-pinch: the view tracks the fingers exactly, so it reads as "settled" every frame.
    if (this.pinching) return;
    if (Math.abs(this.view.k - this.rasterK) < 0.02) return;
    this.setRaster(this.view.k);
    this.applyView();
  }

  private setRaster(k: number): void {
    this.rasterK = k;
    const w = Math.round(this.worldW * k);
    this.svgEl.setAttribute('width', String(w));
    this.svgEl.setAttribute('height', String(w));
    Object.assign(this.world.style, { width: `${w}px`, height: `${w}px`, marginLeft: `${-w / 2}px`, marginTop: `${-w / 2}px` });
  }

  /** Keep the tree on screen: the view center may not leave the outermost ring. */
  private clampTarget(): void {
    const t = this.target;
    const lim = (MAX_RING + 1) * RING * t.k;
    t.x = Math.max(-lim, Math.min(lim, t.x));
    t.y = Math.max(-lim, Math.min(lim, t.y));
  }

  /** Fit the view to the currently visible part of the tree (instant on open, eased on Space). */
  private fit(instant: boolean): void {
    const r = this.box;
    let minX = -60, maxX = 60, minY = -60, maxY = 60;
    for (const v of this.views.values()) {
      if (v.g.classList.contains('hidden')) continue;
      minX = Math.min(minX, v.x - 70);
      maxX = Math.max(maxX, v.x + 70);
      minY = Math.min(minY, v.y - 50);
      maxY = Math.max(maxY, v.y + 60);
    }
    const availW = r.width - 60;
    const availH = r.height - 90;
    const k = Math.max(0.45, Math.min(1.25, availW / (maxX - minX), availH / (maxY - minY)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    this.target = { x: -cx * k, y: -cy * k + 20, k };
    if (instant) {
      this.view = { ...this.target };
      this.setRaster(k);
      this.applyView();
    }
  }

  private applyView(): void {
    const { x, y, k } = this.view;
    // The world layer is centered in the overlay; (x, y) is the screen offset of the world origin.
    this.world.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(k / this.rasterK).toFixed(4)})`;
  }

  /**
   * Every frame while a rank is being proven: the ring fills, a dashed scaffold turns,
   * the icon's outline draws itself (like a build on the stage) and a countdown shows.
   */
  private animateResearch(t: number): void {
    const r = this.game.state.research;
    const v = r ? this.views.get(r.node) : null;
    if (r && v) {
      const p = this.game.researchProgress(r);
      v.progress.setAttribute('stroke-dashoffset', (100 * (1 - p)).toFixed(2));
      v.scaffold.setAttribute('transform', `rotate(${(t * 40) % 360})`);
      if (v.build) {
        if (!v.buildSegs) v.build.setAttribute('stroke-dashoffset', (100 * (1 - p)).toFixed(2));
        else if (Math.abs(p - v.buildP) >= 0.004 || (p >= 1 && v.buildP < 1)) {
          v.buildP = p;
          v.build.setAttribute('d', segmentsUpTo(v.buildSegs, v.buildLen, p));
        }
        v.build.setAttribute('transform', `rotate(${(t * 25) % 360})`);
      }
      // A discovery's "?" fades as its form takes shape.
      if (v.mystery && v.mystery.style.display !== 'none') v.mystery.setAttribute('opacity', (1 - p).toFixed(2));
      setText(v.level, fmtTime(Math.max(0, r.duration - r.elapsed)));
      this.detail.bar.style.transform = `scaleX(${p.toFixed(4)})`;
    }
    // Completion bursts
    this.fx = this.fx.filter((f) => {
      const k = Math.min(1, Math.max(0, (t - f.start) / f.dur)); // the 2nd ring starts a beat later
      const e = 1 - Math.pow(1 - k, 3);
      f.el.setAttribute('r', (f.r0 + (f.r1 - f.r0) * e).toFixed(1));
      f.el.setAttribute('opacity', ((1 - k) * 0.9).toFixed(2));
      if (k >= 1) f.el.remove();
      return k < 1;
    });
  }

  /** A proven rank: two rings ripple out of the node. */
  private burst(v: NodeView): void {
    const t = performance.now() / 1000;
    const color = BRANCHES[v.node.branch].color;
    [[26, 70, 0.9], [26, 110, 1.4]].forEach(([r0, r1, dur], i) => {
      const el = svg('circle', { cx: v.x, cy: v.y, r: r0, class: 'lat-burst', stroke: color }, this.fxLayer);
      this.fx.push({ el, start: t + i * 0.12, dur, r0, r1 });
    });
    if (v.mystery) v.mystery.removeAttribute('opacity');
  }

  /** Screen position (px, relative to the overlay) of a node under the current view. */
  private screenPos(v: NodeView): { x: number; y: number } {
    const r = this.box;
    return { x: r.width / 2 + this.view.x + v.x * this.view.k, y: r.height / 2 + this.view.y + v.y * this.view.k };
  }

  /**
   * Anchor the detail card beside the selected node: right of it, else left,
   * else below/above (narrow screens). Hidden while the node is off screen.
   */
  private placeCard(): void {
    const card = this.detail.root;
    const v = this.selected ? this.views.get(this.selected) : null;
    if (!v) return;
    const r = this.box;
    const p = this.screenPos(v);
    const { w, h: hgt } = this.cardSize;
    const M = 12; // margin from the overlay edges
    const top0 = 48; // keep clear of the title row
    const gap = 34 * this.view.k + 12; // node radius + breathing room
    const onScreen = p.x > -20 && p.x < r.width + 20 && p.y > -20 && p.y < r.height + 20;
    card.style.visibility = onScreen ? '' : 'hidden';
    const clampY = (y: number) => Math.max(top0, Math.min(r.height - hgt - M, y));
    const clampX = (x: number) => Math.max(M, Math.min(r.width - w - M, x));
    let x: number;
    let y: number;
    let side: string;
    if (p.x + gap + w <= r.width - M) {
      [x, y, side] = [p.x + gap, clampY(p.y - hgt / 2), 'right'];
    } else if (p.x - gap - w >= M) {
      [x, y, side] = [p.x - gap - w, clampY(p.y - hgt / 2), 'left'];
    } else if (p.y + gap + hgt <= r.height - M) {
      [x, y, side] = [clampX(p.x - w / 2), p.y + gap, 'below'];
    } else {
      [x, y, side] = [clampX(p.x - w / 2), Math.max(top0, p.y - gap - hgt), 'above'];
    }
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    card.dataset.side = side;
  }

  /** On selection, ease the camera just enough that the node and its card both fit on screen. */
  private bringIntoView(id: string): void {
    const v = this.views.get(id);
    if (!v) return;
    const r = this.box;
    const card = this.detail.root;
    const k = this.target.k;
    const need = 34 * k + 12 + card.offsetWidth; // node + card beside it
    // Node position under the *target* camera.
    const px = r.width / 2 + this.target.x + v.x * k;
    const py = r.height / 2 + this.target.y + v.y * k;
    const M = 24;
    const fitsRight = px + need <= r.width - M && px >= M;
    const fitsLeft = px - need >= M && px <= r.width - M;
    const wide = r.width >= need * 2 + 60;
    if (wide && !fitsRight && !fitsLeft) {
      // Put the node a bit left of center so the card has room on the right.
      this.target.x += r.width / 2 - card.offsetWidth / 2 - px;
    }
    if (py < 70 || py > r.height - 40) this.target.y += r.height / 2 - py;
    if (!wide && (px < M || px > r.width - M)) this.target.x += r.width / 2 - px;
    this.clampTarget();
  }

  private select(id: string | null): void {
    if (this.selected) this.views.get(this.selected)?.g.classList.remove('selected');
    this.selected = id;
    this.costKey = '';
    if (id) this.views.get(id)?.g.classList.add('selected');
    this.update();
    if (id) {
      this.bringIntoView(id);
      // restart the pop-in animation
      const card = this.detail.root;
      card.classList.remove('pop');
      void card.offsetWidth;
      card.classList.add('pop');
    }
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
      const researching = s.research?.node === n.id;
      g.classList.toggle('researching', researching);
      if (!researching) setText(v.level, n.maxRank === 0 && rank > 0 ? `∞ ${rank}` : '');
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
        e.classList.toggle('flowing', researching);
      }
    }
    this.updateDetail();
  }

  private updateDetail(): void {
    const d = this.detail;
    const id = this.selected;
    d.root.classList.toggle('closed', !id);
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
        : isShape(n.icon) ? iconSvg(n.icon, 34) : h('span', { class: 'ld-glyph', text: glyph(n.icon) }),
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
          lines.push(h('div', { class: 'ld-cost-line', attrs: { 'data-k': k } }, [iconSvg(k, 16), h('span', { text: `${fmtInt(v)} ${v === 1 ? SHAPES[k].name : SHAPES[k].plural}` })]));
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

    const r = s.research;
    const mine = r?.node === id;
    d.root.classList.toggle('proving', mine);
    if (mine) {
      d.btn.disabled = false;
      setText(d.btn, 'Cancel (full refund)');
      setText(d.time, `Proving… ${fmtTime(Math.max(0, r!.duration - r!.elapsed))} left`);
    } else {
      d.btn.disabled = !sk.canBuySkill(s, n);
      setText(
        d.btn,
        maxed ? 'Mastered'
        : r ? `Proving ${SKILL_MAP[r.node].name}…`
        : rank > 0 ? `Advance to rank ${rank + 1}` : 'Prove',
      );
      setText(d.time, maxed ? '' : `Takes ${fmtTime(sk.researchTime(s, n))}`);
    }
  }
}
