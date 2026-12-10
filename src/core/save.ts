import { createInitialState, type GameState } from './state';

const KEY = 'vertex.save.v1';

export function saveState(s: GameState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch (e) {
    console.warn('[vertex] save failed', e);
  }
}

export function loadState(): GameState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return createInitialState();
    return merge(JSON.parse(raw));
  } catch (e) {
    console.warn('[vertex] load failed, starting fresh', e);
    return createInitialState();
  }
}

export function clearSave(): void {
  localStorage.removeItem(KEY);
}

export function exportSave(s: GameState): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(s))));
}

export function importSave(code: string): GameState {
  const json = decodeURIComponent(escape(atob(code.trim())));
  return merge(JSON.parse(json));
}

/** Merge a (possibly older) saved object onto fresh defaults. */
function merge(data: Partial<GameState> & { theorems?: unknown[] }): GameState {
  const base = createInitialState();
  // v0.2 → v0.3: the old Theorems were replaced by the Lattice skill tree.
  // Refund a flat amount of Insight per old theorem so nothing feels lost.
  if (Array.isArray(data.theorems) && data.theorems.length) {
    data.insight = (data.insight ?? 0) + data.theorems.length * 10;
    delete data.theorems;
  }
  return {
    ...base,
    ...data,
    shapes: { ...base.shapes, ...data.shapes },
    revealed: { ...base.revealed, ...data.revealed },
    stats: {
      ...base.stats,
      ...data.stats,
      built: { ...base.stats.built, ...data.stats?.built },
      sold: { ...base.stats.sold, ...data.stats?.sold },
    },
    settings: { ...base.settings, ...data.settings },
    slots: data.slots?.length ? data.slots : base.slots,
    skills: { ...data.skills },
    skillRev: 0,
  };
}
