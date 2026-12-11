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
type V4 = [number, number, number, number];

/** Wireframe model. Vertices are 3D, or 4D (rotated in 4D, then perspective-projected to 3D). */
export interface Model3D {
  verts: number[][];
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
function edgesByMinDistance(vs: number[][]): [number, number][] {
  const d = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));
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


/** Sierpiński tetrahedron, two levels deep: 16 small tetrahedra (96 edges). */
function sierpinskiModel(): Model3D {
  const base: V3[] = [
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ].map(([x, y, z]) => [x / Math.sqrt(3), y / Math.sqrt(3), z / Math.sqrt(3)] as V3);
  let tets: V3[][] = [base];
  for (let level = 0; level < 2; level++) {
    tets = tets.flatMap((t) =>
      t.map((corner) => t.map((v) => [(v[0] + corner[0]) / 2, (v[1] + corner[1]) / 2, (v[2] + corner[2]) / 2] as V3)),
    );
  }
  const verts: V3[] = [];
  const edges: [number, number][] = [];
  for (const t of tets) {
    const o = verts.length;
    verts.push(...t);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) edges.push([o + i, o + j]);
  }
  return { verts, edges };
}

function polytope4(raw: number[][]): Model3D {
  const r = Math.max(...raw.map((v) => Math.hypot(...v)));
  const verts = raw.map((v) => v.map((x) => x / r));
  return { verts, edges: edgesByMinDistance(verts) };
}

/** Distinct permutations of a 4-vector. */
function perms4(v: number[]): number[][] {
  const out = new Map<string, number[]>();
  const rec = (rest: number[], acc: number[]) => {
    if (!rest.length) out.set(acc.join(','), acc);
    rest.forEach((x, i) => rec([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, x]));
  };
  rec(v, []);
  return [...out.values()];
}

/** Apply every sign combination to the non-zero entries. */
function withSigns(v: number[]): number[][] {
  return signs(4).map((sg) => v.map((x, i) => x * sg[i])).filter((p, i, all) => all.findIndex((q) => q.join() === p.join()) === i);
}

/** The 600-cell: 120 vertices, 720 edges. */
function cell600Raw(): number[][] {
  const out: number[][] = [];
  out.push(...withSigns([0.5, 0.5, 0.5, 0.5]));
  for (const p of perms4([1, 0, 0, 0])) out.push(...withSigns(p));
  // Even permutations of ½(φ, 1, 1/φ, 0).
  const base = [PHI / 2, 0.5, 1 / (2 * PHI), 0];
  const even = [
    [0, 1, 2, 3], [0, 2, 3, 1], [0, 3, 1, 2], [1, 0, 3, 2], [1, 2, 0, 3], [1, 3, 2, 0],
    [2, 0, 1, 3], [2, 1, 3, 0], [2, 3, 0, 1], [3, 0, 2, 1], [3, 1, 0, 2], [3, 2, 1, 0],
  ];
  for (const e of even) out.push(...withSigns(e.map((i) => base[i])));
  return out;
}

/** The 3-sphere drawn as linked Hopf circles (each fiber is a great circle in 4D). */
function hypersphereModel(): Model3D {
  const verts: V4[] = [];
  const edges: [number, number][] = [];
  const N = 26;
  // Eight fibers on the Clifford torus (they project to interlocking circles), and two near the poles.
  const fibers: [number, number][] = [
    ...Array.from({ length: 8 }, (_, k): [number, number] => [Math.PI / 4, (k / 8) * Math.PI * 2]),
    [Math.PI / 12, 0],
    [(5 * Math.PI) / 12, Math.PI],
  ];
  {
    for (const [eta, xi] of fibers) {
      const start = verts.length;
      for (let i = 0; i < N; i++) {
        const t = (i / N) * Math.PI * 2;
        verts.push([Math.cos(eta) * Math.cos(t), Math.cos(eta) * Math.sin(t), Math.sin(eta) * Math.cos(t + xi), Math.sin(eta) * Math.sin(t + xi)]);
      }
      for (let i = 0; i < N; i++) edges.push([start + i, start + ((i + 1) % N)]);
    }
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
  sierpinski: sierpinskiModel(),
  tesseract: polytope4(signs(4)),
  cell24: polytope4(perms4([1, 1, 0, 0]).flatMap(withSigns)),
  cell600: polytope4(cell600Raw()),
  hypersphere: hypersphereModel(),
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
  // 4D: turn in the XW and ZW planes (tied to the 3D angles), then perspective down to 3D.
  const aw = ax * 0.8 + ay * 0.3;
  const cw = Math.cos(aw);
  const sw = Math.sin(aw);
  const cw2 = Math.cos(aw * 0.7);
  const sw2 = Math.sin(aw * 0.7);
  const p = m.verts.map((v) => {
    let [x, y, z] = v;
    if (v.length === 4) {
      let w = v[3];
      const x0 = x * cw - w * sw;
      w = x * sw + w * cw;
      const z0 = z * cw2 - w * sw2;
      w = z * sw2 + w * cw2;
      const k = 2.4 / (2.8 - w);
      x = x0 * k;
      y *= k;
      z = z0 * k;
    }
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


// ───────────────────────── 2D patterns & fractals (path outlines) ─────────────────────────

const f2 = (n: number) => n.toFixed(2);
const polyPath = (p: [number, number][]) => `M${p.map(([x, y]) => `${f2(x)} ${f2(y)}`).join('L')}Z`;

/** Golden spiral (logarithmic, growth φ per quarter turn), centered in its own bounding box. */
function goldenSpiralPoints(size: number): [number, number][] {
  const turns = 3.25;
  const steps = 90;
  const raw: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const th = (i / steps) * turns * Math.PI * 2;
    const r = Math.pow(PHI, (2 * th) / Math.PI - turns * 4);
    raw.push([Math.cos(th) * r, Math.sin(th) * r]);
  }
  const xs = raw.map((p) => p[0]);
  const ys = raw.map((p) => p[1]);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const half = Math.max(Math.max(...xs) - cx, Math.max(...ys) - cy);
  return raw.map(([x, y]) => [((x - cx) / half) * size, ((y - cy) / half) * size]);
}

function goldenSpiralPath(size: number): string {
  return `M${goldenSpiralPoints(size).map(([x, y]) => `${f2(x)} ${f2(y)}`).join('L')}`;
}

/** Penrose "sun": five kites around a point, ringed by ten rhombi. */
function penrosePath(size: number): string {
  const a = (k: number) => -Math.PI / 2 + (k * Math.PI) / 5;
  const at = (r: number, k: number): [number, number] => [Math.cos(a(k)) * r, Math.sin(a(k)) * r];
  const r1 = size * 0.58;
  let d = '';
  for (let k = 0; k < 10; k += 2) d += polyPath([[0, 0], at(r1, k - 1), at(r1, k), at(r1, k + 1)]);
  for (let k = 0; k < 10; k++) d += polyPath([at(r1, k), at(size * 0.86, k + 0.5), at(size, k + 1), at(r1, k + 1)]);
  return d;
}

/** Koch snowflake, three iterations (192 points). */
function kochPath(size: number): string {
  let p = regularPolygon(3, size, -Math.PI / 2);
  for (let it = 0; it < 3; it++) {
    const next: [number, number][] = [];
    for (let i = 0; i < p.length; i++) {
      const [ax, ay] = p[i];
      const [bx, by] = p[(i + 1) % p.length];
      const dx = (bx - ax) / 3;
      const dy = (by - ay) / 3;
      const c: [number, number] = [ax + dx, ay + dy];
      const e: [number, number] = [ax + 2 * dx, ay + 2 * dy];
      // Peak: rotate the middle third by −60° (outward for clockwise-in-screen points).
      const px = c[0] + dx * 0.5 + dy * (Math.sqrt(3) / 2);
      const py = c[1] + dy * 0.5 - dx * (Math.sqrt(3) / 2);
      next.push(p[i], c, [px, py], e);
    }
    p = next;
  }
  return polyPath(p);
}

/** Mandelbrot set silhouette: the main cardioid, the period-2 disc and a few smaller bulbs. */
function mandelbrotPath(size: number): string {
  const k = size * 1.18;
  const cx = -0.56; // horizontal center of the set
  const P = (x: number, y: number) => `${f2((x - cx) * k)} ${f2(y * k)}`;
  const pts: string[] = [];
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    pts.push(P(Math.cos(t) / 2 - Math.cos(2 * t) / 4, Math.sin(t) / 2 - Math.sin(2 * t) / 4));
  }
  let d = `M${pts.join('L')}Z`;
  const disc = (x: number, y: number, r: number) => {
    const q: string[] = [];
    for (let i = 0; i < 28; i++) {
      const t = (i / 28) * Math.PI * 2;
      q.push(P(x + Math.cos(t) * r, y + Math.sin(t) * r));
    }
    d += `M${q.join('L')}Z`;
  };
  disc(-1, 0, 0.25);
  disc(-1.31, 0, 0.06);
  disc(-0.123, 0.745, 0.095);
  disc(-0.123, -0.745, 0.095);
  disc(0.282, 0.53, 0.044);
  disc(0.282, -0.53, 0.044);
  return d;
}

const PATHS_2D: Partial<Record<ShapeId, (size: number) => string>> = {
  golden_spiral: goldenSpiralPath,
  penrose: penrosePath,
  koch: kochPath,
  mandelbrot: mandelbrotPath,
};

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
  const path2d = PATHS_2D[id];
  if (path2d) return svg('path', { d: path2d(size) }, parent);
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
    // Dense wireframes (600-cell: 720 edges) get hairlines, or they read as a filled blob.
    const dense = MODELS[id]!.edges.length > 300;
    svg('path', { ...common, 'stroke-width': dense ? 0.4 : 0.9, opacity: dense ? 0.18 : 0.3 }, g);
    svg('path', { ...common, 'stroke-width': dense ? 0.7 : 1.4, opacity: dense ? 0.8 : 1 }, g);
    update3D(g, id, size, 0.5, 0.6);
    return g;
  }

  if (id === 'circle') {
    svg('circle', { r: size, fill: hexA(color, 0.05), stroke: color, 'stroke-width': 1.4 }, g);
    svg('line', { x1: 0, y1: 0, x2: size, y2: 0, stroke: color, 'stroke-width': 1, opacity: 0.7 }, g);
    svg('circle', { r: Math.max(1.4, size * 0.1), fill: color }, g);
    return g;
  }

  if (PATHS_2D[id]) {
    const o = outline(id, size, g);
    o.setAttribute('fill', id === 'golden_spiral' ? 'none' : hexA(color, 0.1));
    o.setAttribute('stroke', color);
    o.setAttribute('stroke-width', id === 'koch' || id === 'mandelbrot' ? '1.1' : '1.2');
    o.setAttribute('stroke-linejoin', 'round');
    if (id === 'golden_spiral') {
      // The golden rectangle the spiral lives in (its bounding box).
      const p = goldenSpiralPoints(size);
      const xs = p.map((q) => q[0]);
      const ys = p.map((q) => q[1]);
      const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
      const box = { x: x0, y: y0, width: Math.max(...xs) - x0, height: Math.max(...ys) - y0 };
      svg('rect', { ...box, fill: 'none', stroke: color, 'stroke-width': 0.7, opacity: 0.35 }, g);
    }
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

/** Straight segments (x1 y1 x2 y2…) of a path that uses only M, L and Z (all our outlines). */
export function pathSegments(d: string): number[] {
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

/** Total length of segments from pathSegments(). */
export function segmentsLength(segs: number[]): number {
  let len = 0;
  for (let k = 0; k < segs.length; k += 4) len += Math.hypot(segs[k + 2] - segs[k], segs[k + 3] - segs[k + 1]);
  return len;
}

/**
 * Path data for segments drawn edge by edge up to progress p (0..1) of their total length.
 * A dash pattern restarts on every subpath, so a multi-piece outline (a solid: one subpath
 * per edge) drawn with stroke-dashoffset finishes long before p reaches 1; this does not.
 */
export function segmentsUpTo(segs: number[], total: number, p: number): string {
  let left = p * total;
  let d = '';
  for (let k = 0; k < segs.length && left > 0; k += 4) {
    const [x1, y1, x2, y2] = [segs[k], segs[k + 1], segs[k + 2], segs[k + 3]];
    const len = Math.hypot(x2 - x1, y2 - y1);
    const f = len > left ? left / len : 1;
    d += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${(x1 + (x2 - x1) * f).toFixed(1)} ${(y1 + (y2 - y1) * f).toFixed(1)}`;
    left -= len;
  }
  return d;
}
