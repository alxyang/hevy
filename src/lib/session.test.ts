import { describe, expect, it } from 'vitest';
import { limitTemplate } from './defaults';
import {
  addItem,
  adjustTimer,
  createSession,
  finalizeSession,
  logItem,
  nextPending,
  pyramid,
  removeLastPending,
  sessionStats,
  shouldAutoClose,
  skipTimer,
  updateItem,
} from './session';
import type { Session } from './types';

const T0 = 1_700_000_000_000;
const MIN = 60_000;

function logNext(session: Session, result: 'sent' | 'fell', at: number): Session {
  const next = nextPending(session);
  if (!next) throw new Error('nothing left to log');
  return logItem(session, next.block.id, next.item.id, result, at);
}

describe('template', () => {
  it('is 5 warm-ups with 1:00 rest, then 10 limit boulders with 5:00 rest', () => {
    const r = limitTemplate(T0);
    expect(r.blocks.map((b) => [b.name, b.count, b.restSec])).toEqual([
      ['Warm-up', 5, 60],
      ['Limit', 10, 300],
    ]);
  });

  it('becomes a session with one row per boulder', () => {
    const s = createSession(limitTemplate(T0), T0);
    expect(s.blocks.map((b) => b.items.length)).toEqual([5, 10]);
    expect(s.timer).toBeNull();
    expect(nextPending(s)?.block.name).toBe('Warm-up');
  });
});

describe('rest timer', () => {
  it('starts the block rest after each logged boulder', () => {
    let s = createSession(limitTemplate(T0), T0);
    s = logNext(s, 'sent', T0 + MIN);
    expect(s.timer).toEqual({ startedAt: T0 + MIN, endsAt: T0 + 2 * MIN, blockName: 'Warm-up' });

    // Finish the warm-ups: the 5th warm-up still rests with the warm-up time.
    for (let i = 0; i < 4; i++) s = logNext(s, 'sent', T0 + 2 * MIN);
    expect(s.timer?.endsAt).toBe(T0 + 3 * MIN);

    s = logNext(s, 'fell', T0 + 10 * MIN);
    expect(s.timer).toEqual({ startedAt: T0 + 10 * MIN, endsAt: T0 + 15 * MIN, blockName: 'Limit' });
  });

  it('does not start after the very last boulder', () => {
    let s = createSession(limitTemplate(T0), T0);
    for (let i = 0; i < 15; i++) s = logNext(s, 'sent', T0 + i * MIN);
    expect(nextPending(s)).toBeNull();
    expect(s.timer).toBeNull();
  });

  it('does not restart when changing the result of a logged boulder', () => {
    let s = createSession(limitTemplate(T0), T0);
    s = logNext(s, 'sent', T0);
    const first = s.blocks[0].items[0];
    const timer = s.timer;
    s = logItem(s, s.blocks[0].id, first.id, 'fell', T0 + 20_000);
    expect(s.blocks[0].items[0].result).toBe('fell');
    expect(s.timer).toBe(timer);
  });

  it('un-logging keeps the timer and frees the row', () => {
    let s = createSession(limitTemplate(T0), T0);
    s = logNext(s, 'sent', T0);
    const id = s.blocks[0].items[0].id;
    s = logItem(s, s.blocks[0].id, id, null, T0 + 1000);
    expect(s.blocks[0].items[0]).toMatchObject({ result: null, doneAt: null });
    expect(s.timer).not.toBeNull();
    expect(nextPending(s)?.item.id).toBe(id);
  });

  it('has no timer for blocks with zero rest', () => {
    const routine = limitTemplate(T0);
    routine.blocks[0].restSec = 0;
    const s = logNext(createSession(routine, T0), 'sent', T0);
    expect(s.timer).toBeNull();
  });

  it('can be extended, shortened and skipped', () => {
    let s = logNext(createSession(limitTemplate(T0), T0), 'sent', T0);
    s = adjustTimer(s, 15_000, T0 + 1000);
    expect(s.timer?.endsAt).toBe(T0 + 75_000);
    s = adjustTimer(s, -15_000, T0 + 1000);
    expect(s.timer?.endsAt).toBe(T0 + 60_000);
    // Pulling the end into the past ends the rest.
    expect(adjustTimer(s, -15_000, T0 + 50_000).timer).toBeNull();
    expect(skipTimer(s, T0 + 2000).timer).toBeNull();
  });
});

describe('auto-close', () => {
  it('closes after the configured idle time', () => {
    const s = createSession(limitTemplate(T0), T0);
    expect(shouldAutoClose(s, T0 + 119 * MIN, 120)).toBe(false);
    expect(shouldAutoClose(s, T0 + 120 * MIN, 120)).toBe(true);
  });

  it('counts logging as activity', () => {
    let s = createSession(limitTemplate(T0), T0);
    s = logNext(s, 'sent', T0 + 100 * MIN);
    expect(shouldAutoClose(s, T0 + 150 * MIN, 120)).toBe(false);
    // The 1:00 rest it started counts too: idle from 101 min.
    expect(shouldAutoClose(s, T0 + 220 * MIN, 120)).toBe(false);
    expect(shouldAutoClose(s, T0 + 221 * MIN, 120)).toBe(true);
  });

  it('counts a running rest as activity', () => {
    let s = createSession(limitTemplate(T0), T0);
    s = { ...s, timer: { startedAt: T0, endsAt: T0 + 30 * MIN, blockName: 'Long' } };
    expect(shouldAutoClose(s, T0 + 40 * MIN, 30)).toBe(false);
    expect(shouldAutoClose(s, T0 + 60 * MIN, 30)).toBe(true);
  });

  it('can be turned off', () => {
    const s = createSession(limitTemplate(T0), T0);
    expect(shouldAutoClose(s, T0 + 1000 * MIN, 0)).toBe(false);
  });
});

describe('finishing', () => {
  it('keeps only logged boulders and drops empty blocks', () => {
    let s = createSession(limitTemplate(T0), T0);
    s = logNext(s, 'sent', T0 + MIN);
    s = logNext(s, 'fell', T0 + 2 * MIN);
    const done = finalizeSession(s, T0 + 3 * MIN, 'finished')!;
    expect(done.blocks).toHaveLength(1);
    expect(done.blocks[0].items).toHaveLength(2);
    expect(done).toMatchObject({ endedAt: T0 + 3 * MIN, endReason: 'finished', timer: null });
  });

  it('returns null when nothing was logged', () => {
    expect(finalizeSession(createSession(limitTemplate(T0), T0), T0, 'auto-closed')).toBeNull();
  });
});

describe('editing', () => {
  it('adds boulders with the last grade and removes only unlogged ones', () => {
    let s = createSession(limitTemplate(T0), T0);
    const block = s.blocks[1];
    s = updateItem(s, block.id, block.items[9].id, { grade: 'V6', attempts: 0 }, T0);
    expect(s.blocks[1].items[9]).toMatchObject({ grade: 'V6', attempts: 1 });
    s = addItem(s, block.id, T0);
    expect(s.blocks[1].items).toHaveLength(11);
    expect(s.blocks[1].items[10].grade).toBe('V6');
    s = removeLastPending(s, block.id, T0);
    expect(s.blocks[1].items).toHaveLength(10);
  });
});

describe('stats', () => {
  it('counts sends, flashes and the top grade, and builds a pyramid', () => {
    let s = createSession(limitTemplate(T0), T0);
    const [warm, limit] = s.blocks;
    const set = (blockId: string, itemId: string, grade: string, attempts: number, result: 'sent' | 'fell') => {
      s = updateItem(s, blockId, itemId, { grade, attempts }, T0);
      s = logItem(s, blockId, itemId, result, T0);
    };
    set(warm.id, warm.items[0].id, 'V2', 1, 'sent');
    set(warm.id, warm.items[1].id, 'V3', 1, 'sent');
    set(limit.id, limit.items[0].id, 'V6', 3, 'sent');
    set(limit.id, limit.items[1].id, 'V7', 4, 'fell');
    set(limit.id, limit.items[2].id, 'V3', 2, 'sent');

    const stats = sessionStats({ ...s, endedAt: T0 + 90 * MIN });
    expect(stats).toMatchObject({ logged: 5, sends: 4, flashes: 2, attempts: 11, topSend: 'V6', durationMs: 90 * MIN });
    expect(pyramid(s.blocks.flatMap((b) => b.items))).toEqual([
      { grade: 'V6', sends: 1, flashes: 0 },
      { grade: 'V3', sends: 2, flashes: 1 },
      { grade: 'V2', sends: 1, flashes: 1 },
    ]);
  });
});
