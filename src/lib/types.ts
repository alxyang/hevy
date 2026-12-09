export type GradeSystem = 'v' | 'font';

/** Boulders log a grade and sent/fell; campus logs how far up a rung ladder you got, per side. */
export type BlockKind = 'boulder' | 'campus';
export type Side = 'L' | 'R';

/** One group in a routine, e.g. "Warm-up: 5 boulders, 1:00 rest". */
export interface RoutineBlock {
  id: string;
  /** Missing on blocks saved before campus existed: those are boulder blocks. */
  kind?: BlockKind;
  name: string;
  /** How many boulders the block has. For campus: ladders × 2 sides. */
  count: number;
  /** Rest timer started after each boulder in this block. 0 = no timer. */
  restSec: number;
  /** Grade pre-filled on each boulder, if any. */
  targetGrade: string | null;
  /** Campus only: rung ladders, e.g. [1, 3, 5]. Each is done leading left, then right. */
  ladders?: number[][];
}

export interface Routine {
  id: string;
  name: string;
  blocks: RoutineBlock[];
  updatedAt: number;
}

export type ItemResult = 'sent' | 'flash' | 'fell';

/** One exercise in the warm-up checklist, e.g. "Scapular pulls · 10". */
export interface WarmupExercise {
  id: string;
  text: string;
}

/** A warm-up exercise as ticked off in a session. */
export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface SessionItem {
  id: string;
  grade: string | null;
  /** null until logged. For campus, sent = whole ladder, fell = stopped short. */
  result: ItemResult | null;
  doneAt: number | null;
  /** Campus only: the target ladder, the leading side, and the rungs actually hit (ascending). */
  ladder?: number[];
  side?: Side;
  hits?: number[];
}

export interface SessionBlock {
  id: string;
  kind?: BlockKind;
  name: string;
  restSec: number;
  items: SessionItem[];
}

export interface RestTimer {
  startedAt: number;
  endsAt: number;
  /** Name of the block whose rest this is. */
  blockName: string;
}

export type EndReason = 'finished' | 'auto-closed';

export interface Session {
  id: string;
  name: string;
  routineId: string | null;
  startedAt: number;
  /** Last time the climber touched the session; drives auto-close. */
  lastActivityAt: number;
  endedAt: number | null;
  endReason: EndReason | null;
  /** The warm-up checklist, copied in when the session starts. */
  warmup: ChecklistItem[];
  blocks: SessionBlock[];
  notes: string;
  timer: RestTimer | null;
}

export interface Settings {
  gradeSystem: GradeSystem;
  /** Close the active session after this many minutes without activity. */
  autoCloseMinutes: number;
  sound: boolean;
  /** 0..1 */
  volume: number;
  /** Play the alarm through a media track so it fires with the screen locked. */
  lockScreenAlarm: boolean;
  vibrate: boolean;
  notifications: boolean;
  keepAwake: boolean;
  /** Short heads-up beep this many seconds before the rest ends. 0 = off. */
  warningSec: number;
}

export interface AppState {
  version: 4;
  routines: Routine[];
  /** Warm-up checklist shown at the start of every session. */
  warmup: WarmupExercise[];
  active: Session | null;
  /** Finished sessions, newest first. */
  history: Session[];
  settings: Settings;
  /** One-off message to show the user (e.g. that a session was auto-closed). */
  notice: string | null;
}
