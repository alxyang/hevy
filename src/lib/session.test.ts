import { describe, expect, it } from 'vitest';
import { hangBlock, limitTemplate } from './defaults';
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
  toggleCampusRung,
  rungButtons,
  parseLadder,
  rungsHit,
  toggleWarmup,
  setGrade,
  boulderItems,
  campusLabel,
  failedRung,
  routineSummary,
} from './session';
import type { Session } from './types';

const T0 = 1_700_000_000_000;
const MIN = 60_000;

/** The template with only one kind of block. */
function only(kind: 'boulder' | 'hang' | 'campus') {
  const r = limitTemplate(T0);
  return { ...r, blocks: r.blocks.filter((b) => (b.kind ?? 'boulder') === kind) };
}
const boulders = () => only('boulder');

function logNext(session: Session, result: 'sent' | 'fell', at: number): Session {
  const next = nextPending(session);
  if (!next) throw new Error('nothing left to log');
  return logItem(session, next.block.id, next.item.id, result, at);
}

describe('template', () => {
  it('is hangboard (4 sets on 15 mm, 4 on 20 mm, 1:00 rest), campus with 3:00 rest, then 5 warm-ups and 10 limit boulders', () => {
    const r = limitTemplate(T0);
    expect(r.blocks.map((b) => [b.name, b.edgeMm, b.count, b.restSec])).toEqual([
      ['Hangboard', 15, 4, 60],
      ['Hangboard', 20, 4, 60],
      ['Campus', undefined, 6, 180],
      ['Warm-up', undefined, 5, 60],
      ['Limit', undefined, 10, 300],
    ]);
    expect(r.blocks[2].ladders).toEqual([
      [1, 3, 5],
      [1, 4, 6],
      [1, 3, 6],
    ]);
    expect(routineSummary(r)).toBe(
      'hangboard 15 mm × 4 (1 min rest) → hangboard 20 mm × 4 (1 min rest) → campus 1-3-5, 1-4-6, 1-3-6 L/R (3 min rest) → 5 warm-up (1 min rest) → 10 limit (5 min rest)',
    );
  });

  it('becomes a session with one row per hangboard set, campus side and boulder', () => {
    const s = createSession(limitTemplate(T0), T0);
    expect(s.blocks.map((b) => b.items.length)).toEqual([4, 4, 6, 5, 10]);
    expect(s.timer).toBeNull();
    expect(describeRef(nextPending(s)!)).toBe('Hangboard · 15 mm · set 1 of 4');
  });
});

describe('rest timer', () => {
  it('starts the block rest after each logged boulder', () => {
    let s = createSession(boulders(), T0);
    s = logNext(s, 'sent', T0 + MIN);
    expect(s.timer).toEqual({ startedAt: T0 + MIN, endsAt: T0 + 2 * MIN, blockName: 'Warm-up' });

    // Finish the warm-ups: the 5th warm-up still rests with the warm-up time.
    for (let i = 0; i < 4; i++) s = logNext(s, 'sent', T0 + 2 * MIN);
    expect(s.timer?.endsAt).toBe(T0 + 3 * MIN);

    s = logNext(s, 'fell', T0 + 10 * MIN);
    expect(s.timer).toEqual({ startedAt: T0 + 10 * MIN, endsAt: T0 + 15 * MIN, blockName: 'Limit' });
  });

  it('does not start after the very last boulder', () => {
    let s = createSession(boulders(), T0);
    for (let i = 0; nextPending(s); i++) s = logNext(s, 'sent', T0 + i * MIN);
    expect(nextPending(s)).toBeNull();
    expect(s.timer).toBeNull();
  });

  it('does not restart when changing the result of a logged boulder', () => {
    let s = createSession(boulders(), T0);
    s = logNext(s, 'sent', T0);
    const first = s.blocks[0].items[0];
    const timer = s.timer;
    s = logItem(s, s.blocks[0].id, first.id, 'fell', T0 + 20_000);
    expect(s.blocks[0].items[0].result).toBe('fell');
    expect(s.timer).toBe(timer);
  });

  it('un-logging keeps the timer and frees the row', () => {
    let s = createSession(boulders(), T0);
    s = logNext(s, 'sent', T0);
    const id = s.blocks[0].items[0].id;
    s = logItem(s, s.blocks[0].id, id, null, T0 + 1000);
    expect(s.blocks[0].items[0]).toMatchObject({ result: null, doneAt: null });
    expect(s.timer).not.toBeNull();
    expect(nextPending(s)?.item.id).toBe(id);
  });

  it('has no timer for blocks with zero rest', () => {
    const routine = boulders();
    routine.blocks[0].restSec = 0;
    const s = logNext(createSession(routine, T0), 'sent', T0);
    expect(s.timer).toBeNull();
  });

  it('can be extended, shortened and skipped', () => {
    let s = logNext(createSession(boulders(), T0), 'sent', T0);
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
    const s = createSession(boulders(), T0);
    expect(shouldAutoClose(s, T0 + 119 * MIN, 120)).toBe(false);
    expect(shouldAutoClose(s, T0 + 120 * MIN, 120)).toBe(true);
  });

  it('counts logging as activity', () => {
    let s = createSession(boulders(), T0);
    s = logNext(s, 'sent', T0 + 100 * MIN);
    expect(shouldAutoClose(s, T0 + 150 * MIN, 120)).toBe(false);
    // The 1:00 rest it started counts too: idle from 101 min.
    expect(shouldAutoClose(s, T0 + 220 * MIN, 120)).toBe(false);
    expect(shouldAutoClose(s, T0 + 221 * MIN, 120)).toBe(true);
  });

  it('counts a running rest as activity', () => {
    let s = createSession(boulders(), T0);
    s = { ...s, timer: { startedAt: T0, endsAt: T0 + 30 * MIN, blockName: 'Long' } };
    expect(shouldAutoClose(s, T0 + 40 * MIN, 30)).toBe(false);
    expect(shouldAutoClose(s, T0 + 60 * MIN, 30)).toBe(true);
  });

  it('can be turned off', () => {
    const s = createSession(boulders(), T0);
    expect(shouldAutoClose(s, T0 + 1000 * MIN, 0)).toBe(false);
  });
});

describe('finishing', () => {
  it('keeps only logged boulders and drops empty blocks', () => {
    let s = createSession(boulders(), T0);
    s = logNext(s, 'sent', T0 + MIN);
    s = logNext(s, 'fell', T0 + 2 * MIN);
    const done = finalizeSession(s, T0 + 3 * MIN, 'finished')!;
    expect(done.blocks).toHaveLength(1);
    expect(done.blocks[0].items).toHaveLength(2);
    expect(done).toMatchObject({ endedAt: T0 + 3 * MIN, endReason: 'finished', timer: null });
  });

  it('returns null when nothing was logged', () => {
    expect(finalizeSession(createSession(boulders(), T0), T0, 'auto-closed')).toBeNull();
  });
});

describe('editing', () => {
  it('adds boulders with the last grade and removes only unlogged ones', () => {
    let s = createSession(boulders(), T0);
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
    let s = createSession(boulders(), T0);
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
    let s = createSession(boulders(), T0);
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

describe('hangboard', () => {
  it('rests 1:00 after every set, including between the 15 mm and 20 mm edges', () => {
    let s = createSession(only('hang'), T0);
    s = logNext(s, 'sent', T0);
    expect(s.timer).toEqual({ startedAt: T0, endsAt: T0 + MIN, blockName: 'Hangboard · 15 mm' });
    for (let i = 1; i <= 3; i++) s = logNext(s, 'sent', T0 + i * 2 * MIN);
    expect(s.timer).toEqual({ startedAt: T0 + 6 * MIN, endsAt: T0 + 7 * MIN, blockName: 'Hangboard · 15 mm' });
    expect(describeRef(nextPending(s)!)).toBe('Hangboard · 20 mm · set 1 of 4');
    s = logNext(s, 'fell', T0 + 8 * MIN);
    expect(s.timer).toEqual({ startedAt: T0 + 8 * MIN, endsAt: T0 + 9 * MIN, blockName: 'Hangboard · 20 mm' });
  });

  it('Done toggles without a flash', () => {
    expect(resultAfterTap(null, 'sent', false)).toBe('sent');
    expect(resultAfterTap('sent', 'sent', false)).toBeNull();
    expect(resultAfterTap('sent', 'fell', false)).toBe('fell');
  });

  it('is not counted as boulders or sends', () => {
    const s = logNext(createSession(limitTemplate(T0), T0), 'sent', T0);
    expect(sessionStats(s)).toMatchObject({ logged: 1, boulders: 0, sends: 0 });
    expect(boulderItems(s)).toHaveLength(15);
  });

  it('takes a custom edge and number of sets', () => {
    const s = createSession({ ...only('hang'), blocks: [hangBlock(10, 6)] }, T0);
    expect(s.blocks[0]).toMatchObject({ kind: 'hang', edgeMm: 10, restSec: 60 });
    expect(s.blocks[0].items).toHaveLength(6);
  });
});

describe('campus', () => {
  const campusOf = (s: Session) => s.blocks.find((b) => b.kind === 'campus')!;
  const tap = (s: Session, item: number, ...rungs: number[]) => {
    for (const r of rungs) s = toggleCampusRung(s, campusOf(s).id, campusOf(s).items[item].id, r, T0);
    return s;
  };

  it('does each ladder leading left, then right', () => {
    const items = campusOf(createSession(limitTemplate(T0), T0)).items;
    expect(items.map((i) => `${i.ladder?.join('')}${i.side}`)).toEqual(['135L', '135R', '146L', '146R', '136L', '136R']);
  });

  it('offers rungs 1 to 6, then half rungs up to 8', () => {
    const item = campusOf(createSession(limitTemplate(T0), T0)).items[0];
    expect(rungButtons(item)).toEqual([1, 2, 3, 4, 5, 6, 6.5, 7, 7.5, 8]);
    expect(rungButtons({ ...item, ladder: [1, 5, 9] })).toEqual([1, 2, 3, 4, 5, 6, 6.5, 7, 7.5, 8, 9]);
  });

  it('says "Fail" with the ladder when an attempt stops short, and marks the rung it came off on', () => {
    let s = createSession(only('campus'), T0);
    s = tap(s, 0, 1, 3, 5);
    s = tap(s, 5, 1, 3);
    s = tap(s, 3, 1, 4, 6.5);
    const items = campusOf(s).items;
    expect(campusLabel(items[0])).toBe('✓ Hit 1-3-5');
    expect(failedRung(items[0])).toBeNull();
    expect(campusLabel(items[5])).toBe('Fail 1-3-6');
    expect(failedRung(items[5])).toBe(6);
    expect(campusLabel(items[3])).toBe('✓ Hit 1-4-6.5');
    expect(campusLabel(items[1])).toBeNull();
  });

  it('records the rungs hit; reaching the top rung or higher is the full ladder', () => {
    let s = createSession(limitTemplate(T0), T0);
    s = tap(s, 0, 1, 3, 5);
    s = tap(s, 1, 1, 3);
    s = tap(s, 2, 1, 4, 7); // overshot 1-4-6
    s = tap(s, 3, 4); // only noted the top rung reached
    const [l1, r1, l2, r2] = campusOf(s).items;
    expect(l1).toMatchObject({ result: 'sent', hits: [1, 3, 5] });
    expect(r1).toMatchObject({ result: 'fell', hits: [1, 3] });
    expect(l2).toMatchObject({ result: 'sent', hits: [1, 4, 7] });
    expect(r2).toMatchObject({ result: 'fell', hits: [4] });
    expect(rungsHit(r1)).toEqual([1, 3]);
  });

  it('keeps hits in order whatever order they are tapped', () => {
    const s = tap(createSession(limitTemplate(T0), T0), 0, 5, 1, 3);
    expect(campusOf(s).items[0].hits).toEqual([1, 3, 5]);
  });

  it('rests 3:00 once both sides of a ladder are done, not between left and right', () => {
    let s = createSession(only('campus'), T0);
    const block = campusOf(s);
    const [l1, r1, l2] = block.items.map((i) => i.id);
    s = toggleCampusRung(s, block.id, l1, 1, T0);
    s = toggleCampusRung(s, block.id, l1, 3, T0 + 1000);
    expect(s.timer).toBeNull();
    s = toggleCampusRung(s, block.id, r1, 1, T0 + 20_000);
    expect(s.timer).toEqual({ startedAt: T0 + 20_000, endsAt: T0 + 20_000 + 3 * MIN, blockName: 'Campus' });
    // More rungs on the same side don't restart it.
    s = toggleCampusRung(s, block.id, r1, 3, T0 + 22_000);
    expect(s.timer?.startedAt).toBe(T0 + 20_000);
    // Starting the next ladder ends the rest early.
    s = toggleCampusRung(s, block.id, l2, 1, T0 + MIN);
    expect(s.timer).toBeNull();
  });

  it('rests even if the right side is logged first', () => {
    let s = createSession(only('campus'), T0);
    const block = campusOf(s);
    s = toggleCampusRung(s, block.id, block.items[1].id, 1, T0);
    expect(s.timer).toBeNull();
    s = toggleCampusRung(s, block.id, block.items[0].id, 1, T0 + 1000);
    expect(s.timer?.endsAt).toBe(T0 + 1000 + 3 * MIN);
  });

  it('untapping everything clears the attempt', () => {
    let s = createSession(only('campus'), T0);
    const block = campusOf(s);
    const id = block.items[0].id;
    s = toggleCampusRung(s, block.id, id, 1, T0);
    s = toggleCampusRung(s, block.id, id, 3, T0 + 2000);
    s = toggleCampusRung(s, block.id, id, 5, T0 + 3000);
    s = toggleCampusRung(s, block.id, id, 5, T0 + 4000);
    expect(campusOf(s).items[0]).toMatchObject({ result: 'fell', hits: [1, 3] });
    s = toggleCampusRung(s, block.id, id, 1, T0 + 5000);
    s = toggleCampusRung(s, block.id, id, 3, T0 + 6000);
    expect(campusOf(s).items[0]).toMatchObject({ result: null, hits: [], doneAt: null });
  });

  it('names the next attempt for the alarm', () => {
    let s = createSession(only('campus'), T0);
    expect(describeRef(nextPending(s)!)).toBe('Campus · 1-3-5 left');
    s = tap(s, 0, 1, 3, 5);
    expect(describeRef(nextPending(s)!)).toBe('Campus · 1-3-5 right');
  });

  it('is not counted as boulders or sends', () => {
    const s = tap(createSession(limitTemplate(T0), T0), 0, 1, 3, 5);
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
    expect(parseLadder('136.5')).toEqual([1, 3, 6.5]);
    expect(parseLadder('1-3-6.5')).toEqual([1, 3, 6.5]);
    expect(parseLadder('1-3-6.3')).toBeNull();
    expect(parseLadder('1.3.5')).toBeNull();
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
