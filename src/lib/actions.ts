/**
 * Every change to app state goes through here. Actions that can start or move
 * a rest timer re-arm the lock-screen alarm synchronously, because browsers
 * only allow audio to start inside the tap that caused it.
 */
import * as alarm from './alarm';
import { limitTemplate } from './defaults';
import { newId } from './id';
import * as S from './session';
import { appStore, coerceState, freshState } from './store';
import type { ItemResult, RestTimer, Routine, Session, Settings, WarmupExercise } from './types';
import { formatDuration, formatTime } from './time';

const now = () => Date.now();

function updateActive(fn: (s: Session) => Session): void {
  appStore.set((st) => (st.active ? { ...st, active: fn(st.active) } : st));
}

export function restMessage(session: Session): alarm.AlarmMessage {
  const next = S.nextPending(session);
  return {
    title: `Resting · ${session.timer?.blockName ?? ''}`.trim(),
    detail: next ? `Next: ${S.describeRef(next)}` : 'Last boulder done',
  };
}

/** Run a change, then make the lock-screen alarm match the (possibly new) timer. */
function withTimerSync(change: () => void, force = false): void {
  const before: RestTimer | null = appStore.get().active?.timer ?? null;
  change();
  const st = appStore.get();
  const after = st.active?.timer ?? null;
  if (!after) {
    if (before || force) alarm.disarm();
    return;
  }
  if (!force && before && before.endsAt === after.endsAt && before.startedAt === after.startedAt) return;
  alarm.armRest(after.endsAt, st.settings, restMessage(st.active!));
}

export function startSession(routineId: string | null): void {
  alarm.unlockAudio();
  const st = appStore.get();
  if (st.active) return;
  const routine = routineId ? (st.routines.find((r) => r.id === routineId) ?? null) : null;
  appStore.set({ ...st, active: S.createSession(routine, now(), st.warmup), notice: null });
}

export function logItem(blockId: string, itemId: string, result: ItemResult | null): void {
  alarm.unlockAudio();
  withTimerSync(() => updateActive((s) => S.logItem(s, blockId, itemId, result, now())));
}

/**
 * A tap on Sent or Fell (Done or Fail on a hangboard set). Reads the stored
 * result, so quick double taps can't act on a stale row.
 */
export function tapResult(blockId: string, itemId: string, button: 'sent' | 'fell'): void {
  const block = appStore.get().active?.blocks.find((b) => b.id === blockId);
  const item = block?.items.find((i) => i.id === itemId);
  if (block && item) logItem(blockId, itemId, S.resultAfterTap(item.result, button, S.isBoulder(block)));
}

/** Tap a rung on a campus attempt to mark it hit (or not). */
export function toggleCampusRung(blockId: string, itemId: string, rung: number): void {
  alarm.unlockAudio();
  withTimerSync(() => updateActive((s) => S.toggleCampusRung(s, blockId, itemId, rung, now())));
}

export function toggleWarmup(itemId: string): void {
  updateActive((s) => S.toggleWarmup(s, itemId, now()));
}

export function saveWarmup(list: WarmupExercise[]): void {
  appStore.set((st) => ({ ...st, warmup: list.filter((w) => w.text.trim()).map((w) => ({ ...w, text: w.text.trim() })) }));
}

export function setGrade(blockId: string, itemId: string, grade: string | null): void {
  updateActive((s) => S.setGrade(s, blockId, itemId, grade, now()));
}

export function addItem(blockId: string): void {
  updateActive((s) => S.addItem(s, blockId, now()));
}

export function removeLastPending(blockId: string): void {
  updateActive((s) => S.removeLastPending(s, blockId, now()));
}

export function setBlockRest(blockId: string, restSec: number): void {
  updateActive((s) => S.updateBlock(s, blockId, { restSec }, now()));
}

export function addBlock(name: string, restSec: number): void {
  updateActive((s) => S.addBlock(s, name, restSec, now()));
}

export function setNotes(notes: string): void {
  updateActive((s) => ({ ...s, notes, lastActivityAt: now() }));
}

export function adjustTimer(deltaSec: number): void {
  alarm.unlockAudio();
  withTimerSync(() => updateActive((s) => S.adjustTimer(s, deltaSec * 1000, now())));
}

export function skipTimer(): void {
  withTimerSync(() => updateActive((s) => S.skipTimer(s, now())));
}

/** The rest ran out on its own. Not counted as activity. */
export function timerElapsed(): void {
  updateActive((s) => ({ ...s, timer: null }));
}

/** Finish the active session. Returns the saved session, or null if nothing was logged. */
export function finishSession(): Session | null {
  const st = appStore.get();
  if (!st.active) return null;
  alarm.stopAll();
  const done = S.finalizeSession(st.active, now(), 'finished');
  appStore.set({ ...st, active: null, history: done ? [done, ...st.history] : st.history });
  return done;
}

export function discardSession(): void {
  alarm.stopAll();
  appStore.set((st) => ({ ...st, active: null }));
}

/** Close a session nobody has touched for a while; it ends at its last activity. */
export function autoCloseSession(): void {
  const st = appStore.get();
  if (!st.active) return;
  alarm.stopAll();
  const endedAt = Math.min(now(), S.lastActiveAt(st.active));
  const done = S.finalizeSession(st.active, endedAt, 'auto-closed');
  const idle = formatDuration(st.settings.autoCloseMinutes * 60_000);
  const notice = done
    ? `Your session from ${formatTime(st.active.startedAt)} was closed and saved after ${idle} without activity.`
    : `An empty session from ${formatTime(st.active.startedAt)} was closed after ${idle} without activity.`;
  appStore.set({ ...st, active: null, history: done ? [done, ...st.history] : st.history, notice });
}

export function deleteSession(id: string): void {
  appStore.set((st) => ({ ...st, history: st.history.filter((s) => s.id !== id) }));
}

export function saveRoutine(routine: Routine): void {
  const saved = { ...routine, updatedAt: now() };
  appStore.set((st) => ({
    ...st,
    routines: st.routines.some((r) => r.id === routine.id)
      ? st.routines.map((r) => (r.id === routine.id ? saved : r))
      : [...st.routines, saved],
  }));
}

export function deleteRoutine(id: string): void {
  appStore.set((st) => ({ ...st, routines: st.routines.filter((r) => r.id !== id) }));
}

export function duplicateRoutine(id: string): void {
  const original = appStore.get().routines.find((r) => r.id === id);
  if (!original) return;
  saveRoutine({
    ...original,
    id: newId(),
    name: `${original.name} (copy)`,
    blocks: original.blocks.map((b) => ({ ...b, id: newId() })),
  });
}

export function addTemplateRoutine(): void {
  saveRoutine(limitTemplate());
}

export function updateSettings(patch: Partial<Settings>): void {
  const alarmChanged = ['sound', 'lockScreenAlarm', 'warningSec'].some((k) => k in patch);
  const apply = () => appStore.set((st) => ({ ...st, settings: { ...st.settings, ...patch } }));
  // Toggling the alarm mode mid-rest re-arms it (this runs inside the tap).
  if (alarmChanged) withTimerSync(apply, true);
  else apply();
}

export function clearNotice(): void {
  appStore.set((st) => ({ ...st, notice: null }));
}

export function exportData(): string {
  const { notice: _notice, ...rest } = appStore.get();
  return JSON.stringify(rest, null, 2);
}

/** Replace all data with an exported backup. Returns false if the file isn't one. */
export function importData(json: string): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return false;
  }
  const state = coerceState(parsed);
  if (!state) return false;
  alarm.stopAll();
  appStore.set({ ...state, notice: null });
  return true;
}

export function resetAll(): void {
  alarm.stopAll();
  appStore.set(freshState());
}
