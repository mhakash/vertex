/**
 * Gradual reveal rules — loaded from `config/reveals.json`.
 * Once revealed, a key stays revealed forever.
 * UI elements check `state.revealed[key]` to decide visibility.
 *
 * A rule's `when` is a set of thresholds that must ALL be met:
 *   { "built": { "dot": 2 } }   lifetime count made of a shape
 *   { "owned": { "cube": 1 } }  current count held
 *   { "energy": 0.3 }           current Energy (likewise "insight")
 * `{ "auto": "shapes" }` expands to one rule per buildable shape (minus `except`):
 * revealed once each ingredient has been made (Dots: the full recipe amount).
 */
import type { GameState } from '../core/state';
import raw from './config/reveals.json';
import { arr, counts, fail, num, obj, str } from './check';
import { BUILDABLE, SHAPES, SHAPE_IDS, type ShapeId } from './shapes';

export interface RevealRule {
  key: string;
  when: (s: GameState) => boolean;
  message?: string;
  /** The rule's `built` thresholds, if any (the sim bot uses them to explore). */
  built?: Partial<Record<ShapeId, number>>;
}

const F = 'reveals.json';

function condition(v: unknown, w: string): (s: GameState) => boolean {
  const c = obj(v, w);
  const checks: ((s: GameState) => boolean)[] = [];
  for (const [k, x] of Object.entries(c)) {
    if (k === 'built' || k === 'owned') {
      const need = Object.entries(counts(x, SHAPE_IDS, `${w}.${k}`)) as [ShapeId, number][];
      checks.push(k === 'built'
        ? (s) => need.every(([id, n]) => s.stats.built[id] >= n)
        : (s) => need.every(([id, n]) => s.shapes[id] >= n));
    } else if (k === 'energy' || k === 'insight') {
      const n = num(x, `${w}.${k}`, { min: 0 });
      checks.push((s) => s[k] >= n);
    } else {
      fail(w, `unknown condition "${k}" (use built, owned, energy, insight)`);
    }
  }
  return (s) => checks.every((f) => f(s));
}

function shapeRule(id: ShapeId, message?: string): RevealRule {
  const recipe = Object.entries(SHAPES[id].recipe) as [ShapeId, number][];
  return {
    key: id,
    when: (s) => recipe.every(([k, n]) => s.stats.built[k] >= (k === 'dot' ? n : 1)),
    message: message?.replace('{name}', SHAPES[id].name),
  };
}

export const REVEALS: RevealRule[] = arr(obj(raw, F).rules, `${F} rules`).flatMap((v, i): RevealRule[] => {
  const r = obj(v, `${F} rules[${i}]`);
  const message = r.message === undefined ? undefined : str(r.message, `${F} rules[${i}].message`);
  if (r.auto !== undefined) {
    if (r.auto !== 'shapes') fail(`${F} rules[${i}].auto`, 'only "shapes" is supported');
    const except = arr(r.except ?? [], `${F} rules[${i}].except`);
    return BUILDABLE.filter((id) => !except.includes(id)).map((id) => shapeRule(id, message));
  }
  const key = str(r.key, `${F} rules[${i}].key`);
  const built = obj(r.when, `${F} rule "${key}".when`).built as RevealRule['built'];
  return [{ key, when: condition(r.when, `${F} rule "${key}".when`), message, built }];
});
