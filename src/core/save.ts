import { createInitialState, type GameState } from './state';

/**
 * Bump the key when the save format changes incompatibly (we're pre-release:
 * old saves are simply discarded, no migrations).
 */
const KEY = 'vertex.save.v5';
const OLD_KEYS = ['vertex.save.v1', 'vertex.save.v3', 'vertex.save.v4'];

export function saveState(s: GameState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch (e) {
    console.warn('[vertex] save failed', e);
  }
}

export function loadState(): GameState {
  for (const k of OLD_KEYS) localStorage.removeItem(k);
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

/** Merge a saved object onto fresh defaults (fills in fields added since the save). */
function merge(data: Partial<GameState>): GameState {
  const base = createInitialState();
  return {
    ...base,
    ...data,
    shapes: { ...base.shapes, ...data.shapes },
    revealed: { ...base.revealed, ...data.revealed },
    log: Array.isArray(data.log) ? data.log : [],
    quests: { active: { ...data.quests?.active }, done: { ...data.quests?.done } },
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
    research: data.research ?? null,
  };
}
