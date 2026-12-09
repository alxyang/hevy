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
  resultAfterTap,
  describeRef,
  logCampus,
  parseLadder,
  rungsHit,
  toggleWarmup,
  setGrade,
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
  it('is 5 warm-ups with 1:00 rest, 10 limit boulders with 5:00 rest, then campus with 3:00 rest', () => {
    const r = limitTemplate(T0);
    expect(r.blocks.map((b) => [b.name, b.count, b.restSec])).toEqual([
      ['Warm-up', 5, 60],
      ['Limit', 10, 300],
      ['Campus', 6, 180],
    ]);
    expect(r.blocks[2].ladders).toEqual([
      [1, 3, 5],
      [1, 4, 6],
      [1, 3, 6],
    ]);
  });

  it('becomes a session with one row per boulder and per campus side', () => {
    const s = createSession(limitTemplate(T0), T0);
    expect(s.blocks.map((b) => b.items.length)).toEqual([5, 10, 6]);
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
    for (let i = 0; nextPending(s); i++) s = logNext(s, 'sent', T0 + i * MIN);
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
    s = setGrade(s, block.id, block.items[9].id, 'V6', T0);
    expect(s.blocks[1].items[9].grade).toBe('V6');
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
    const set = (blockId: string, itemId: string, grade: string, result: 'sent' | 'flash' | 'fell') => {
      s = setGrade(s, blockId, itemId, grade, T0);
      s = logItem(s, blockId, itemId, result, T0);
    };
    set(warm.id, warm.items[0].id, 'V2', 'flash');
    set(warm.id, warm.items[1].id, 'V3', 'flash');
    set(limit.id, limit.items[0].id, 'V6', 'sent');
    set(limit.id, limit.items[1].id, 'V7', 'fell');
    set(limit.id, limit.items[2].id, 'V3', 'sent');

    const stats = sessionStats({ ...s, endedAt: T0 + 90 * MIN });
    expect(stats).toMatchObject({ logged: 5, sends: 4, flashes: 2, topSend: 'V6', durationMs: 90 * MIN });
    expect(pyramid(s.blocks.flatMap((b) => b.items))).toEqual([
      { grade: 'V6', sends: 1, flashes: 0 },
      { grade: 'V3', sends: 2, flashes: 1 },
      { grade: 'V2', sends: 1, flashes: 1 },
    ]);
  });
});

describe('result buttons', () => {
  it('Sent cycles sent → flash → unlogged, Fell toggles', () => {
    expect(resultAfterTap(null, 'sent')).toBe('sent');
    expect(resultAfterTap('sent', 'sent')).toBe('flash');
    expect(resultAfterTap('flash', 'sent')).toBeNull();
    expect(resultAfterTap('fell', 'sent')).toBe('sent');
    expect(resultAfterTap(null, 'fell')).toBe('fell');
    expect(resultAfterTap('fell', 'fell')).toBeNull();
    expect(resultAfterTap('flash', 'fell')).toBe('fell');
  });

  it('a double tap on Sent gives a flash and starts the rest only once', () => {
    let s = createSession(limitTemplate(T0), T0);
    const block = s.blocks[0];
    const id = block.items[0].id;
    s = logItem(s, block.id, id, resultAfterTap(null, 'sent'), T0);
    const timer = s.timer;
    s = logItem(s, block.id, id, resultAfterTap('sent', 'sent'), T0 + 300);
    expect(s.blocks[0].items[0].result).toBe('flash');
    expect(s.timer).toBe(timer);
    expect(sessionStats(s)).toMatchObject({ sends: 1, flashes: 1 });
  });
});

describe('campus', () => {
  const campusOf = (s: Session) => s.blocks[2];

  it('does each ladder leading left, then right', () => {
    const items = campusOf(createSession(limitTemplate(T0), T0)).items;
    expect(items.map((i) => `${i.ladder?.join('')}${i.side}`)).toEqual(['135L', '135R', '146L', '146R', '136L', '136R']);
  });

  it('logs the last rung hit: the top rung is a full ladder, less is a miss', () => {
    let s = createSession(limitTemplate(T0), T0);
    const block = campusOf(s);
    s = logCampus(s, block.id, block.items[0].id, 2, T0);
    s = logCampus(s, block.id, block.items[1].id, 1, T0 + MIN);
    const [left, right] = campusOf(s).items;
    expect(left).toMatchObject({ result: 'sent', reached: 2 });
    expect(right).toMatchObject({ result: 'fell', reached: 1 });
    expect(rungsHit(right)).toEqual([1, 3]);
  });

  it('starts the 3:00 rest after each side, and tapping the same rung clears it', () => {
    let s = createSession(limitTemplate(T0), T0);
    const block = campusOf(s);
    s = logCampus(s, block.id, block.items[0].id, 2, T0);
    expect(s.timer).toEqual({ startedAt: T0, endsAt: T0 + 3 * MIN, blockName: 'Campus' });
    // Correcting the rung doesn't restart the rest.
    s = logCampus(s, block.id, block.items[0].id, 1, T0 + 5000);
    expect(s.timer?.startedAt).toBe(T0);
    expect(campusOf(s).items[0]).toMatchObject({ result: 'fell', reached: 1 });
    s = logCampus(s, block.id, block.items[0].id, 1, T0 + 6000);
    expect(campusOf(s).items[0]).toMatchObject({ result: null, reached: null });
  });

  it('names the next attempt for the alarm', () => {
    let s = createSession(limitTemplate(T0), T0);
    for (let i = 0; i < 15; i++) s = logNext(s, 'sent', T0);
    expect(describeRef(nextPending(s)!)).toBe('Campus · 1-3-5 left');
  });

  it('is not counted as boulders or sends', () => {
    let s = createSession(limitTemplate(T0), T0);
    const block = campusOf(s);
    s = logCampus(s, block.id, block.items[0].id, 2, T0);
    expect(sessionStats(s)).toMatchObject({ logged: 1, boulders: 0, sends: 0 });
  });

  it('reads ladders typed in different ways', () => {
    expect(parseLadder('135')).toEqual([1, 3, 5]);
    expect(parseLadder('1-4-6')).toEqual([1, 4, 6]);
    expect(parseLadder(' 1 5 9 ')).toEqual([1, 5, 9]);
    expect(parseLadder('1-5-10')).toEqual([1, 5, 10]);
    expect(parseLadder('1-')).toBeNull();
    expect(parseLadder('')).toBeNull();
    expect(parseLadder('1-0-3')).toBeNull();
  });
});

describe('warm-up checklist', () => {
  const warmup = [
    { id: 'a', text: 'Scapular pulls · 10' },
    { id: 'b', text: 'Cat-cow · 30 sec' },
  ];

  it('is copied into each session unticked', () => {
    const s = createSession(limitTemplate(T0), T0, warmup);
    expect(s.warmup.map((w) => [w.text, w.done])).toEqual([
      ['Scapular pulls · 10', false],
      ['Cat-cow · 30 sec', false],
    ]);
  });

  it('ticks items, and ticking counts as activity', () => {
    let s = createSession(limitTemplate(T0), T0, warmup);
    s = toggleWarmup(s, s.warmup[0].id, T0 + 5 * MIN);
    expect(s.warmup[0].done).toBe(true);
    expect(s.lastActivityAt).toBe(T0 + 5 * MIN);
    s = toggleWarmup(s, s.warmup[0].id, T0 + 6 * MIN);
    expect(s.warmup[0].done).toBe(false);
  });
});
