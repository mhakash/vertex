const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

/** Human friendly number: 3.4, 42, 1.25K, 3.10M ... */
export function fmt(n: number): string {
  if (!Number.isFinite(n)) return '∞';
  const a = Math.abs(n);
  if (a < 10) return strip(n.toFixed(1));
  if (a < 1000) return Math.floor(n).toString();
  let tier = Math.floor(Math.log10(a) / 3);
  let v = n / Math.pow(1000, tier);
  // Avoid "1000.0B" from rounding: roll over to the next suffix.
  if (Math.abs(v) >= 999.95) {
    tier++;
    v /= 1000;
  }
  if (tier >= SUFFIXES.length) return n.toExponential(2);
  return v.toFixed(v < 100 ? 2 : 1) + SUFFIXES[tier];
}

/** At most 3 significant digits (37.5K, 75K, 1.4M): for tight labels like sell buttons. */
export function fmtShort(n: number): string {
  const full = fmt(n);
  const m = /^(-?\d+)\.(\d+)(\D+)$/.exec(full);
  if (!m) return full;
  const keep = Math.max(0, 3 - m[1].replace('-', '').length);
  return strip(Number(`${m[1]}.${m[2]}`).toFixed(keep)) + m[3];
}

/** Whole numbers (shape counts). */
export function fmtInt(n: number): string {
  const f = Math.floor(n);
  return f < 1000 ? f.toString() : fmt(f);
}

export function fmtTime(sec: number): string {
  if (sec < 10) return strip(sec.toFixed(1)) + 's';
  if (sec < 60) return Math.round(sec) + 's';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function strip(s: string): string {
  return s.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}
