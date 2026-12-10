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

/** Vertices for each shape at a given "radius". */
export function shapeVertices(id: ShapeId, size: number): [number, number][] {
  switch (id) {
    case 'dot':
      return [[0, 0]];
    case 'line':
      return [
        [-size, 0],
        [size, 0],
      ];
    case 'triangle':
      return regularPolygon(3, size);
    case 'square':
      return regularPolygon(4, size, -Math.PI / 4);
  }
}

/**
 * The outline primitive only (used for progress drawing with pathLength).
 */
export function outline(id: ShapeId, size: number, parent?: Element): SVGElement {
  const v = shapeVertices(id, size);
  if (id === 'dot') return svg('circle', { r: size, cx: 0, cy: 0 }, parent);
  if (id === 'line') {
    return svg('line', { x1: v[0][0], y1: v[0][1], x2: v[1][0], y2: v[1][1] }, parent);
  }
  return svg('polygon', { points: pts(v) }, parent);
}

/**
 * Full decorated shape (outline + vertex dots) in a <g>, centered at 0,0.
 */
export function drawShape(id: ShapeId, size: number, parent?: Element): SVGGElement {
  const color = SHAPES[id].color;
  const g = svg('g', { class: `shape shape-${id}` }, parent);
  if (id === 'dot') {
    svg('circle', { r: Math.max(2.2, size * 0.22), fill: color }, g);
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
  drawShape(id, id === 'dot' ? 12 : 9, s);
  return s;
}

export function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
