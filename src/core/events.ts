import type { ShapeId } from '../data/shapes';
import type { LogEntry, ShapeCounts } from './state';

export type GameEvents = {
  spark: { amount: number };
  tap: { shape: ShapeId; gain: number };
  buildStart: { shape: ShapeId; slot: number; consumed: Partial<ShapeCounts>; auto: boolean };
  buildComplete: { shape: ShapeId; slot: number };
  buildCancel: { slot: number };
  sell: { shape: ShapeId; amount: number; gain: number };
  /** A Lattice rank finished proving. */
  skill: { id: string; rank: number };
  researchStart: { id: string; duration: number };
  researchCancel: { id: string };
  pulse: { level: number };
  tempo: { level: number };
  reveal: { key: string; message?: string };
  /** A quest appeared on the board. */
  questNew: { id: string };
  /** A quest was claimed (goods paid, reward given). */
  questDone: { id: string };
  fail: { reason: string };
  /** A line was added to the event log (the UI toasts it). */
  log: LogEntry;
};

type Handler<T> = (payload: T) => void;

export class Emitter<E extends Record<string, unknown>> {
  private handlers = new Map<keyof E, Set<Handler<never>>>();
  /** When true, events are swallowed (used for dev time-skips). */
  muted = false;

  on<K extends keyof E>(key: K, fn: Handler<E[K]>): () => void {
    let set = this.handlers.get(key);
    if (!set) this.handlers.set(key, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => set!.delete(fn as Handler<never>);
  }

  emit<K extends keyof E>(key: K, payload: E[K]): void {
    if (this.muted) return;
    this.handlers.get(key)?.forEach((fn) => (fn as Handler<E[K]>)(payload));
  }
}
