export type GradeSystem = 'v' | 'font';

/** One group of boulders in a routine, e.g. "Warm-up: 5 boulders, 1:00 rest". */
export interface RoutineBlock {
  id: string;
  name: string;
  /** How many boulders the block has. */
  count: number;
  /** Rest timer started after each boulder in this block. 0 = no timer. */
  restSec: number;
  /** Grade pre-filled on each boulder, if any. */
  targetGrade: string | null;
}

export interface Routine {
  id: string;
  name: string;
  blocks: RoutineBlock[];
  updatedAt: number;
}

export type ItemResult = 'sent' | 'fell';

export interface SessionItem {
  id: string;
  grade: string | null;
  attempts: number;
  /** null until the boulder is logged. */
  result: ItemResult | null;
  doneAt: number | null;
}

export interface SessionBlock {
  id: string;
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
  version: 1;
  routines: Routine[];
  active: Session | null;
  /** Finished sessions, newest first. */
  history: Session[];
  settings: Settings;
  /** One-off message to show the user (e.g. that a session was auto-closed). */
  notice: string | null;
}
