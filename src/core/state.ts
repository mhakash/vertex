import { RULES } from '../data/rules';
import { SHAPE_IDS, type ShapeId } from '../data/shapes';

export type ShapeCounts = Record<ShapeId, number>;

export interface BuildJob {
  shape: ShapeId;
  elapsed: number;
  duration: number;
  paidEnergy: number;
  paidShapes: Partial<ShapeCounts>;
}

/** A Lattice rank being proven (costs already paid). */
export interface ResearchJob {
  node: string;
  elapsed: number;
  duration: number;
  paid: { energy: number; insight: number; shapes: Partial<ShapeCounts> };
}

export interface SlotState {
  job: BuildJob | null;
  repeat: boolean;
  last: ShapeId | null;
}

export type LogKind = 'reveal' | 'discover' | 'proof' | 'quest';

/** One line of the event log (what toasts announced, kept so nothing is missed). */
export interface LogEntry {
  /** Play time (s) when it happened. */
  t: number;
  kind: LogKind;
  text: string;
  /** Shape it's about (drawn as its icon), if any. */
  shape?: ShapeId;
  /** Dedupe key: an entry with a key is logged only once per save. */
  key?: string;
}

export interface GameState {
  version: 1;
  energy: number;
  insight: number;
  shapes: ShapeCounts;
  /** Skill-tree ranks by node id. */
  skills: Record<string, number>;
  /** Bumped whenever skills change (modifier cache key). */
  skillRev: number;
  /** The Lattice rank being proven right now (one at a time). */
  research: ResearchJob | null;
  pulseLevel: number;
  tempoLevel: number;
  slots: SlotState[];
  revealed: Record<string, boolean>;
  quests: {
    /** On the board: quest id → counters when it appeared ("since" goals count from there). Key order = board order. */
    active: Record<string, Record<string, number>>;
    /** Solved: quest id → play time (s) when solved. */
    done: Record<string, number>;
  };
  /** Event log, oldest first, capped (see LOG_CAP in core/log.ts). */
  log: LogEntry[];
  stats: {
    playTime: number;
    clicks: number;
    taps: number;
    built: ShapeCounts;
    sold: ShapeCounts;
    energyEarned: number;
    insightEarned: number;
    skillsBought: number;
  };
  settings: {
    muted: boolean;
    ambient: boolean;
    /** Lower frame rate and no glow, for laptops on battery. */
    powerSaver: boolean;
    /** The player has pressed the power-saver button; until then touch devices default it on. */
    powerSaverChosen?: boolean;
  };
}

export function zeroShapes(): ShapeCounts {
  return Object.fromEntries(SHAPE_IDS.map((id) => [id, 0])) as ShapeCounts;
}

export function createInitialState(): GameState {
  return {
    version: 1,
    energy: RULES.start.energy,
    insight: RULES.start.insight,
    shapes: { ...zeroShapes(), ...RULES.start.shapes },
    skills: {},
    skillRev: 0,
    research: null,
    pulseLevel: 0,
    tempoLevel: 0,
    slots: [], // filled to the slot count by Game
    revealed: {},
    quests: { active: {}, done: {} },
    log: [],
    stats: {
      playTime: 0,
      clicks: 0,
      taps: 0,
      built: zeroShapes(),
      sold: zeroShapes(),
      energyEarned: 0,
      insightEarned: 0,
      skillsBought: 0,
    },
    settings: { muted: false, ambient: true, powerSaver: false },
  };
}
