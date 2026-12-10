/**
 * Tiny validation helpers for the JSON config in `src/data/config/`.
 * JSON isn't type-checked, so every file is validated when it's loaded (game start, `npm run sim`,
 * `npm run smoke`). A bad value throws with the file and path instead of becoming a silent NaN.
 */
export class ConfigError extends Error {}

export function fail(where: string, msg: string): never {
  throw new ConfigError(`[config] ${where}: ${msg}`);
}

export function num(v: unknown, where: string, opts: { min?: number; int?: boolean } = {}): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(where, `expected a number, got ${JSON.stringify(v)}`);
  if (opts.min !== undefined && v < opts.min) fail(where, `must be ≥ ${opts.min}, got ${v}`);
  if (opts.int && !Number.isInteger(v)) fail(where, `must be a whole number, got ${v}`);
  return v;
}

export function str(v: unknown, where: string): string {
  if (typeof v !== 'string') fail(where, `expected a string, got ${JSON.stringify(v)}`);
  return v;
}

export function obj(v: unknown, where: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(where, 'expected an object');
  return v as Record<string, unknown>;
}

export function arr(v: unknown, where: string): unknown[] {
  if (!Array.isArray(v)) fail(where, 'expected an array');
  return v;
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[], where: string): T {
  if (!allowed.includes(v as T)) fail(where, `${JSON.stringify(v)} is not one of: ${allowed.join(', ')}`);
  return v as T;
}

/** Counts keyed by a known id, e.g. a recipe `{ "line": 3 }`. */
export function counts<K extends string>(v: unknown, ids: readonly K[], where: string): Partial<Record<K, number>> {
  const o = obj(v, where);
  for (const [k, n] of Object.entries(o)) {
    oneOf(k, ids, `${where}.${k}`);
    num(n, `${where}.${k}`, { min: 0 });
  }
  return o as Partial<Record<K, number>>;
}
