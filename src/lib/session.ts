import { gradeScore, hardestGrade } from './grades';
import { newId } from './id';
import type { EndReason, ItemResult, Routine, Session, SessionBlock, SessionItem } from './types';

export function newItem(grade: string | null): SessionItem {
  return { id: newId(), grade, attempts: 1, result: null, doneAt: null };
}

export function createSession(routine: Routine | null, now: number): Session {
  const blocks: SessionBlock[] = routine
    ? routine.blocks.map((b) => ({
        id: newId(),
        name: b.name,
        restSec: b.restSec,
        items: Array.from({ length: Math.max(0, b.count) }, () => newItem(b.targetGrade)),
      }))
    : [{ id: newId(), name: 'Boulders', restSec: 180, items: [newItem(null)] }];
  return {
    id: newId(),
    name: routine?.name ?? 'Session',
    routineId: routine?.id ?? null,
    startedAt: now,
    lastActivityAt: now,
    endedAt: null,
    endReason: null,
    blocks,
    notes: '',
    timer: null,
  };
}

export interface ItemRef {
  block: SessionBlock;
  blockIndex: number;
  item: SessionItem;
  itemIndex: number;
}

/** The first boulder, in routine order, that hasn't been logged yet. */
export function nextPending(session: Session): ItemRef | null {
  for (let bi = 0; bi < session.blocks.length; bi++) {
    const block = session.blocks[bi];
    const ii = block.items.findIndex((i) => i.result === null);
    if (ii !== -1) return { block, blockIndex: bi, item: block.items[ii], itemIndex: ii };
  }
  return null;
}

/** e.g. "Limit · 4 of 10 · V5" */
export function describeRef(ref: ItemRef): string {
  const parts = [`${ref.block.name} · ${ref.itemIndex + 1} of ${ref.block.items.length}`];
  if (ref.item.grade) parts.push(ref.item.grade);
  return parts.join(' · ');
}

function touch(session: Session, now: number): Session {
  return { ...session, lastActivityAt: now };
}

function mapBlock(session: Session, blockId: string, fn: (b: SessionBlock) => SessionBlock): Session {
  return { ...session, blocks: session.blocks.map((b) => (b.id === blockId ? fn(b) : b)) };
}

function mapItem(session: Session, blockId: string, itemId: string, fn: (i: SessionItem) => SessionItem): Session {
  return mapBlock(session, blockId, (b) => ({ ...b, items: b.items.map((i) => (i.id === itemId ? fn(i) : i)) }));
}

/**
 * Log (or un-log, with result null) a boulder. Logging a boulder that wasn't
 * logged yet starts the block's rest timer, unless nothing is left to climb.
 * Changing the result of an already-logged boulder leaves the timer alone.
 */
export function logItem(session: Session, blockId: string, itemId: string, result: ItemResult | null, now: number): Session {
  const block = session.blocks.find((b) => b.id === blockId);
  const item = block?.items.find((i) => i.id === itemId);
  if (!block || !item) return session;

  if (result === null) {
    return touch(mapItem(session, blockId, itemId, (i) => ({ ...i, result: null, doneAt: null })), now);
  }
  if (item.result !== null) {
    return touch(mapItem(session, blockId, itemId, (i) => ({ ...i, result })), now);
  }

  const updated = mapItem(session, blockId, itemId, (i) => ({ ...i, result, doneAt: now }));
  const moreToClimb = nextPending(updated) !== null;
  const timer =
    moreToClimb && block.restSec > 0
      ? { startedAt: now, endsAt: now + block.restSec * 1000, blockName: block.name }
      : null;
  return touch({ ...updated, timer }, now);
}

export function updateItem(
  session: Session,
  blockId: string,
  itemId: string,
  patch: Partial<Pick<SessionItem, 'grade' | 'attempts'>>,
  now: number,
): Session {
  const clean = { ...patch };
  if (clean.attempts !== undefined) clean.attempts = Math.max(1, Math.min(99, Math.round(clean.attempts)));
  return touch(mapItem(session, blockId, itemId, (i) => ({ ...i, ...clean })), now);
}

/** Add a boulder to a block, pre-filled with the grade of the block's last boulder. */
export function addItem(session: Session, blockId: string, now: number): Session {
  return touch(
    mapBlock(session, blockId, (b) => ({ ...b, items: [...b.items, newItem(b.items.at(-1)?.grade ?? null)] })),
    now,
  );
}

/** Remove the block's last boulder if it hasn't been logged. */
export function removeLastPending(session: Session, blockId: string, now: number): Session {
  return touch(
    mapBlock(session, blockId, (b) => {
      const last = b.items.at(-1);
      return last && last.result === null ? { ...b, items: b.items.slice(0, -1) } : b;
    }),
    now,
  );
}

export function updateBlock(
  session: Session,
  blockId: string,
  patch: Partial<Pick<SessionBlock, 'name' | 'restSec'>>,
  now: number,
): Session {
  return touch(mapBlock(session, blockId, (b) => ({ ...b, ...patch })), now);
}

export function addBlock(session: Session, name: string, restSec: number, now: number): Session {
  const block: SessionBlock = { id: newId(), name, restSec, items: [newItem(null)] };
  return touch({ ...session, blocks: [...session.blocks, block] }, now);
}

/** Move the rest timer's end. Pulling it into the past ends the rest without an alarm. */
export function adjustTimer(session: Session, deltaMs: number, now: number): Session {
  if (!session.timer) return session;
  const endsAt = session.timer.endsAt + deltaMs;
  return touch({ ...session, timer: endsAt <= now ? null : { ...session.timer, endsAt } }, now);
}

export function skipTimer(session: Session, now: number): Session {
  return touch({ ...session, timer: null }, now);
}

/** The latest moment the session counts as active: last touch, or the end of a running rest. */
export function lastActiveAt(session: Session): number {
  return Math.max(session.lastActivityAt, session.timer?.endsAt ?? 0);
}

export function shouldAutoClose(session: Session, now: number, autoCloseMinutes: number): boolean {
  if (autoCloseMinutes <= 0) return false;
  return now - lastActiveAt(session) >= autoCloseMinutes * 60_000;
}

/**
 * Turn an active session into a history entry: drop boulders that were never
 * logged and blocks left empty. Returns null if nothing was logged at all.
 */
export function finalizeSession(session: Session, endedAt: number, reason: EndReason): Session | null {
  const blocks = session.blocks
    .map((b) => ({ ...b, items: b.items.filter((i) => i.result !== null) }))
    .filter((b) => b.items.length > 0);
  if (blocks.length === 0) return null;
  return { ...session, blocks, endedAt, endReason: reason, timer: null };
}

export function isFlash(item: SessionItem): boolean {
  return item.result === 'sent' && item.attempts === 1;
}

export interface PyramidRow {
  grade: string;
  sends: number;
  flashes: number;
}

/** Sends grouped by grade, hardest first. */
export function pyramid(items: SessionItem[]): PyramidRow[] {
  const rows = new Map<string, PyramidRow>();
  for (const item of items) {
    if (item.result !== 'sent' || !item.grade) continue;
    const row = rows.get(item.grade) ?? { grade: item.grade, sends: 0, flashes: 0 };
    row.sends += 1;
    if (isFlash(item)) row.flashes += 1;
    rows.set(item.grade, row);
  }
  return [...rows.values()].sort((a, b) => gradeScore(b.grade) - gradeScore(a.grade));
}

export interface SessionStats {
  durationMs: number;
  logged: number;
  planned: number;
  sends: number;
  flashes: number;
  attempts: number;
  topSend: string | null;
}

export function allItems(session: Session): SessionItem[] {
  return session.blocks.flatMap((b) => b.items);
}

export function sessionStats(session: Session, now = Date.now()): SessionStats {
  const items = allItems(session);
  const logged = items.filter((i) => i.result !== null);
  const sent = logged.filter((i) => i.result === 'sent');
  return {
    durationMs: (session.endedAt ?? now) - session.startedAt,
    logged: logged.length,
    planned: items.length,
    sends: sent.length,
    flashes: sent.filter(isFlash).length,
    attempts: logged.reduce((sum, i) => sum + i.attempts, 0),
    topSend: hardestGrade(sent.map((i) => i.grade)),
  };
}

export function routineSummary(routine: Routine): string {
  if (routine.blocks.length === 0) return 'No blocks yet';
  return routine.blocks
    .map((b) => `${b.count} ${b.name.toLowerCase()}${b.restSec > 0 ? ` (${formatShortRest(b.restSec)} rest)` : ''}`)
    .join(' → ');
}

function formatShortRest(sec: number): string {
  if (sec % 60 === 0) return `${sec / 60} min`;
  if (sec < 60) return `${sec}s`;
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
