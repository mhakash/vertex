import { SHAPES, type ShapeId } from '../data/shapes';

export const SVG_NS = 'http://www.w3.org/2000/svg';

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  parent?: Element,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  parent?.appendChild(el);
  return el;
}

export function regularPolygon(n: number, r: number, rot = -Math.PI / 2): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = rot + (i / n) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
}

const pts = (p: [number, number][]) => p.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');

// ───────────────────────── 2D ─────────────────────────

const POLYGON_SIDES: Partial<Record<ShapeId, number>> = { triangle: 3, square: 4, pentagon: 5, hexagon: 6 };

/** Vertices for flat shapes at a given "radius". */
export function shapeVertices(id: ShapeId, size: number): [number, number][] {
  if (id === 'dot') return [[0, 0]];
  if (id === 'line') {
    return [
      [-size, 0],
      [size, 0],
    ];
  }
  const n = POLYGON_SIDES[id];
  if (n) return regularPolygon(n, size, n === 4 ? -Math.PI / 4 : -Math.PI / 2);
  return [];
}

// ───────────────────────── 3D wireframes ─────────────────────────

type V3 = [number, number, number];

export interface Model3D {
  verts: V3[];
  edges: [number, number][];
}

const PHI = (1 + Math.sqrt(5)) / 2;

function normalize(vs: V3[]): V3[] {
  return vs.map(([x, y, z]) => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  });
}

/** Connect every pair of vertices at (approximately) the minimum distance. */
function edgesByMinDistance(vs: V3[]): [number, number][] {
  const d = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let min = Infinity;
  for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) min = Math.min(min, d(vs[i], vs[j]));
  const out: [number, number][] = [];
  for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) if (d(vs[i], vs[j]) < min * 1.01) out.push([i, j]);
  return out;
}

function polyhedron(raw: V3[]): Model3D {
  const verts = normalize(raw);
  return { verts, edges: edgesByMinDistance(verts) };
}

function signs(n: number): number[][] {
  return Array.from({ length: 1 << n }, (_, m) => Array.from({ length: n }, (_, i) => ((m >> i) & 1 ? -1 : 1)));
}

function sphereModel(): Model3D {
  const verts: V3[] = [];
  const edges: [number, number][] = [];
  const N = 28;
  const ring = (fn: (a: number) => V3) => {
    const start = verts.length;
    for (let i = 0; i < N; i++) verts.push(fn((i / N) * Math.PI * 2));
    for (let i = 0; i < N; i++) edges.push([start + i, start + ((i + 1) % N)]);
  };
  // Meridians
  for (const m of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    ring((a) => [Math.cos(a) * Math.cos(m), Math.sin(a), Math.cos(a) * Math.sin(m)]);
  }
  // Latitudes
  for (const lat of [-Math.PI / 4, 0, Math.PI / 4]) {
    const r = Math.cos(lat);
    const y = Math.sin(lat);
    ring((a) => [Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return { verts, edges };
}

export const MODELS: Partial<Record<ShapeId, Model3D>> = {
  tetrahedron: polyhedron([
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ]),
  cube: polyhedron(signs(3) as V3[]),
  octahedron: polyhedron([
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ]),
  icosahedron: polyhedron(
    signs(2).flatMap(([a, b]) => [
      [0, a, b * PHI],
      [a, b * PHI, 0],
      [a * PHI, 0, b],
    ]) as V3[],
  ),
  dodecahedron: polyhedron([
    ...(signs(3) as V3[]),
    ...(signs(2).flatMap(([a, b]) => [
      [0, a / PHI, b * PHI],
      [a / PHI, b * PHI, 0],
      [a * PHI, 0, b / PHI],
    ]) as V3[]),
  ]),
  sphere: sphereModel(),
};

export const is3D = (id: ShapeId) => id in MODELS;

/**
 * Project a 3D model (rotated by ax, ay) to two SVG path strings:
 * edges in front of the center and edges behind it (drawn dimmer).
 */
export function project3D(id: ShapeId, size: number, ax: number, ay: number): { front: string; back: string } {
  const m = MODELS[id]!;
  const cx = Math.cos(ax);
  const sx = Math.sin(ax);
  const cy = Math.cos(ay);
  const sy = Math.sin(ay);
  const p = m.verts.map(([x, y, z]) => {
    // rotate around Y, then X
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y2 = y * cx - z1 * sx;
    const z2 = y * sx + z1 * cx;
    return [x1 * size, y2 * size, z2] as const;
  });
  let front = '';
  let back = '';
  for (const [i, j] of m.edges) {
    const a = p[i];
    const b = p[j];
    const seg = `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
    if (a[2] + b[2] >= 0) front += seg;
    else back += seg;
  }
  return { front, back };
}

/** Update a 3D shape group created by drawShape(). */
export function update3D(g: SVGGElement, id: ShapeId, size: number, ax: number, ay: number): void {
  const { front, back } = project3D(id, size, ax, ay);
  (g.children[0] as SVGPathElement).setAttribute('d', back);
  (g.children[1] as SVGPathElement).setAttribute('d', front);
}

// ───────────────────────── drawing ─────────────────────────

/**
 * The outline primitive only (used for progress drawing with pathLength).
 */
export function outline(id: ShapeId, size: number, parent?: Element): SVGElement {
  if (is3D(id)) {
    const { front, back } = project3D(id, size, 0.5, 0.6);
    return svg('path', { d: back + front }, parent);
  }
  if (id === 'dot' || id === 'circle') return svg('circle', { r: size, cx: 0, cy: 0 }, parent);
  const v = shapeVertices(id, size);
  if (id === 'line') {
    return svg('line', { x1: v[0][0], y1: v[0][1], x2: v[1][0], y2: v[1][1] }, parent);
  }
  return svg('polygon', { points: pts(v) }, parent);
}

/**
 * Full decorated shape in a <g>, centered at 0,0.
 * 3D shapes contain two paths [back, front] updated via update3D().
 */
export function drawShape(id: ShapeId, size: number, parent?: Element): SVGGElement {
  const color = SHAPES[id].color;
  const g = svg('g', { class: `shape shape-${id}` }, parent);

  if (id === 'dot') {
    svg('circle', { r: Math.max(2.2, size * 0.22), fill: color }, g);
    return g;
  }

  if (is3D(id)) {
    const common = { fill: 'none', stroke: color, 'stroke-linecap': 'round' };
    svg('path', { ...common, 'stroke-width': 0.9, opacity: 0.3 }, g);
    svg('path', { ...common, 'stroke-width': 1.4 }, g);
    update3D(g, id, size, 0.5, 0.6);
    return g;
  }

  if (id === 'circle') {
    svg('circle', { r: size, fill: hexA(color, 0.05), stroke: color, 'stroke-width': 1.4 }, g);
    svg('line', { x1: 0, y1: 0, x2: size, y2: 0, stroke: color, 'stroke-width': 1, opacity: 0.7 }, g);
    svg('circle', { r: Math.max(1.4, size * 0.1), fill: color }, g);
    return g;
  }

  const o = outline(id, size, g);
  o.setAttribute('fill', id === 'line' ? 'none' : hexA(color, 0.08));
  o.setAttribute('stroke', color);
  o.setAttribute('stroke-width', '1.4');
  o.setAttribute('stroke-linejoin', 'round');
  const vr = Math.max(1.4, size * 0.09);
  for (const [x, y] of shapeVertices(id, size)) {
    svg('circle', { cx: x, cy: y, r: vr, fill: color }, g);
  }
  return g;
}

/** Small standalone inline icon for the UI. */
export function iconSvg(id: ShapeId, px = 22): SVGSVGElement {
  const s = svg('svg', { width: px, height: px, viewBox: '-12 -12 24 24', class: 'icon' });
  drawShape(id, id === 'dot' ? 12 : is3D(id) ? 10.5 : 9, s);
  return s;
}

export function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
