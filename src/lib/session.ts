import { gradeScore, hardestGrade } from './grades';
import { newId } from './id';
import type { EndReason, ItemResult, Routine, RoutineBlock, Session, SessionBlock, SessionItem, Side, WarmupExercise } from './types';

export function newItem(grade: string | null): SessionItem {
  return { id: newId(), grade, result: null, doneAt: null };
}

export function campusItem(ladder: number[], side: Side): SessionItem {
  return { id: newId(), grade: null, result: null, doneAt: null, ladder: [...ladder], side, hits: [] };
}

export function isCampus(block: { kind?: string }): boolean {
  return block.kind === 'campus';
}

export function isCampusItem(item: SessionItem): boolean {
  return Array.isArray(item.ladder);
}

function sessionBlock(b: RoutineBlock): SessionBlock {
  if (isCampus(b)) {
    return {
      id: newId(),
      kind: 'campus',
      name: b.name,
      restSec: b.restSec,
      items: (b.ladders ?? []).flatMap((l) => [campusItem(l, 'L'), campusItem(l, 'R')]),
    };
  }
  return {
    id: newId(),
    name: b.name,
    restSec: b.restSec,
    items: Array.from({ length: Math.max(0, b.count) }, () => newItem(b.targetGrade)),
  };
}

export function createSession(routine: Routine | null, now: number, warmup: WarmupExercise[] = []): Session {
  const blocks: SessionBlock[] = routine
    ? routine.blocks.map(sessionBlock)
    : [{ id: newId(), name: 'Boulders', restSec: 180, items: [newItem(null)] }];
  return {
    id: newId(),
    name: routine?.name ?? 'Session',
    routineId: routine?.id ?? null,
    startedAt: now,
    lastActivityAt: now,
    endedAt: null,
    endReason: null,
    warmup: warmup.map((w) => ({ id: newId(), text: w.text, done: false })),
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

export const sideName = (side: Side | undefined) => (side === 'R' ? 'right' : 'left');

export function formatLadder(ladder: number[]): string {
  return ladder.join('-');
}

/**
 * Read a ladder typed as "1-3-5", "1 3 5" or "135" (single-digit rungs).
 * Returns null unless it has at least two rungs.
 */
export function parseLadder(text: string): number[] | null {
  const trimmed = text.trim();
  const parts = /\D/.test(trimmed) ? trimmed.split(/\D+/).filter(Boolean) : trimmed.split('');
  const rungs = parts.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  return rungs.length >= 2 && rungs.length === parts.length ? rungs : null;
}

/** Rungs on the board. Campus rows offer a button for each. */
export const CAMPUS_RUNGS = 9;

/** The rungs a campus attempt actually hit, e.g. [1, 3] on a 1-3-5 ladder. */
export function rungsHit(item: SessionItem): number[] {
  return item.hits ?? [];
}

/** Buttons to show for a campus attempt: 1–9, or higher if the ladder goes higher. */
export function rungButtons(item: SessionItem): number[] {
  const top = Math.max(CAMPUS_RUNGS, ...(item.ladder ?? []), ...(item.hits ?? []));
  return Array.from({ length: top }, (_, i) => i + 1);
}

/** e.g. "Limit · 4 of 10 · V5", or "Campus · 1-4-6 right" */
export function describeRef(ref: ItemRef): string {
  if (ref.item.ladder) return `${ref.block.name} · ${formatLadder(ref.item.ladder)} ${sideName(ref.item.side)}`;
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

/**
 * What a tap on a result button does. Sent cycles through
 * unlogged → sent → flash → unlogged, so a double tap logs a flash.
 * Fell toggles.
 */
export function resultAfterTap(current: ItemResult | null, button: 'sent' | 'fell'): ItemResult | null {
  if (button === 'fell') return current === 'fell' ? null : 'fell';
  if (current === 'sent') return 'flash';
  if (current === 'flash') return null;
  return 'sent';
}

/**
 * Tap a rung on a campus attempt: marks it hit, or un-marks it. Reaching the
 * ladder's top rung (or higher) counts as sent, anything less as fell, and
 * no rungs at all clears the attempt. The first rung tapped starts the rest.
 */
export function toggleCampusRung(session: Session, blockId: string, itemId: string, rung: number, now: number): Session {
  const item = session.blocks.find((b) => b.id === blockId)?.items.find((i) => i.id === itemId);
  if (!item?.ladder) return session;
  const had = item.hits ?? [];
  const hits = had.includes(rung) ? had.filter((r) => r !== rung) : [...had, rung].sort((a, b) => a - b);
  const top = item.ladder[item.ladder.length - 1];
  const result: ItemResult | null = hits.length === 0 ? null : Math.max(...hits) >= top ? 'sent' : 'fell';
  return logItem(mapItem(session, blockId, itemId, (i) => ({ ...i, hits })), blockId, itemId, result, now);
}

/** Tick (or untick) a warm-up exercise. Counts as activity. */
export function toggleWarmup(session: Session, itemId: string, now: number): Session {
  return touch({ ...session, warmup: session.warmup.map((w) => (w.id === itemId ? { ...w, done: !w.done } : w)) }, now);
}

export function setGrade(session: Session, blockId: string, itemId: string, grade: string | null, now: number): Session {
  return touch(mapItem(session, blockId, itemId, (i) => ({ ...i, grade })), now);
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

/** A boulder that was sent or flashed (campus attempts don't count). */
export function isSend(item: SessionItem): boolean {
  return !isCampusItem(item) && (item.result === 'sent' || item.result === 'flash');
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
    if (!isSend(item) || !item.grade) continue;
    const row = rows.get(item.grade) ?? { grade: item.grade, sends: 0, flashes: 0 };
    row.sends += 1;
    if (item.result === 'flash') row.flashes += 1;
    rows.set(item.grade, row);
  }
  return [...rows.values()].sort((a, b) => gradeScore(b.grade) - gradeScore(a.grade));
}

export interface SessionStats {
  durationMs: number;
  /** Everything logged / planned, boulders and campus. */
  logged: number;
  planned: number;
  /** Boulders only from here on. */
  boulders: number;
  sends: number;
  flashes: number;
  topSend: string | null;
}

export function allItems(session: Session): SessionItem[] {
  return session.blocks.flatMap((b) => b.items);
}

export function sessionStats(session: Session, now = Date.now()): SessionStats {
  const items = allItems(session);
  const logged = items.filter((i) => i.result !== null);
  const boulders = logged.filter((i) => !isCampusItem(i));
  const sent = boulders.filter(isSend);
  return {
    durationMs: (session.endedAt ?? now) - session.startedAt,
    logged: logged.length,
    planned: items.length,
    boulders: boulders.length,
    sends: sent.length,
    flashes: sent.filter((i) => i.result === 'flash').length,
    topSend: hardestGrade(sent.map((i) => i.grade)),
  };
}

export function routineSummary(routine: Routine): string {
  if (routine.blocks.length === 0) return 'No blocks yet';
  return routine.blocks
    .map((b) => {
      const what = isCampus(b)
        ? `${b.name.toLowerCase()} ${(b.ladders ?? []).map(formatLadder).join(', ')} L/R`
        : `${b.count} ${b.name.toLowerCase()}`;
      return `${what}${b.restSec > 0 ? ` (${formatShortRest(b.restSec)} rest)` : ''}`;
    })
    .join(' → ');
}

function formatShortRest(sec: number): string {
  if (sec % 60 === 0) return `${sec / 60} min`;
  if (sec < 60) return `${sec}s`;
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
