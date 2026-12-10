import { SHAPE_IDS, type ShapeId } from '../data/shapes';
import type { TheoremId } from '../data/theorems';

export type ShapeCounts = Record<ShapeId, number>;

export interface BuildJob {
  shape: ShapeId;
  elapsed: number;
  duration: number;
  paidEnergy: number;
  paidShapes: Partial<ShapeCounts>;
}

export interface SlotState {
  job: BuildJob | null;
  repeat: boolean;
  last: ShapeId | null;
}

export interface GameState {
  version: 1;
  energy: number;
  insight: number;
  shapes: ShapeCounts;
  theorems: TheoremId[];
  pulseLevel: number;
  tempoLevel: number;
  slots: SlotState[];
  revealed: Record<string, boolean>;
  stats: {
    playTime: number;
    clicks: number;
    taps: number;
    built: ShapeCounts;
    sold: ShapeCounts;
    energyEarned: number;
    insightEarned: number;
  };
  settings: {
    muted: boolean;
    ambient: boolean;
  };
}

export function zeroShapes(): ShapeCounts {
  return Object.fromEntries(SHAPE_IDS.map((id) => [id, 0])) as ShapeCounts;
}

export function createInitialState(): GameState {
  return {
    version: 1,
    energy: 0,
    insight: 0,
    shapes: zeroShapes(),
    theorems: [],
    pulseLevel: 0,
    tempoLevel: 0,
    slots: [{ job: null, repeat: false, last: null }],
    revealed: {},
    stats: {
      playTime: 0,
      clicks: 0,
      taps: 0,
      built: zeroShapes(),
      sold: zeroShapes(),
      energyEarned: 0,
      insightEarned: 0,
    },
    settings: { muted: false, ambient: true },
  };
}
