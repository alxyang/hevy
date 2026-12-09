import { describe, expect, it } from 'vitest';
import { coerceState } from './store';

const v1Template = {
  id: 'r1',
  name: 'Limit bouldering',
  updatedAt: 0,
  blocks: [
    { id: 'b1', name: 'Warm-up', count: 5, restSec: 60, targetGrade: null },
    { id: 'b2', name: 'Limit', count: 10, restSec: 300, targetGrade: null },
  ],
};

const oldSession = {
  id: 's1',
  name: 'Limit bouldering',
  routineId: 'r1',
  startedAt: 0,
  lastActivityAt: 0,
  endedAt: 1,
  endReason: 'finished',
  blocks: [{ id: 'b1', name: 'Warm-up', restSec: 60, items: [{ id: 'i1', grade: 'V2', attempts: 1, result: 'sent', doneAt: 0 }] }],
  notes: '',
  timer: null,
};

describe('loading saved data', () => {
  it('upgrades version 1: hangboard and campus on the untouched template, default warm-up, sessions without a checklist', () => {
    const custom = { ...v1Template, id: 'r2', name: 'Mine' };
    const state = coerceState({ version: 1, routines: [v1Template, custom], history: [oldSession], active: null, settings: {} })!;
    expect(state.version).toBe(4);
    expect(state.routines[0].blocks.map((b) => b.name)).toEqual(['Hangboard', 'Hangboard', 'Campus', 'Warm-up', 'Limit']);
    expect(state.routines[0].blocks.map((b) => b.edgeMm)).toEqual([15, 20, undefined, undefined, undefined]);
    expect(state.routines[1].blocks.map((b) => b.name)).toEqual(['Warm-up', 'Limit']);
    expect(state.warmup.length).toBe(9);
    expect(state.history[0].warmup).toEqual([]);
    expect(state.history[0].blocks[0].items[0].result).toBe('sent');
  });

  it('upgrades version 2: hangboard, then campus, on the untouched template; converts logged campus attempts', () => {
    const campus = { id: 'c', kind: 'campus', name: 'Campus', count: 6, restSec: 180, targetGrade: null, ladders: [[1, 3, 5], [1, 4, 6], [1, 3, 6]] };
    const v2Template = { ...v1Template, blocks: [...v1Template.blocks, campus] };
    const edited = { ...v2Template, id: 'r2', blocks: [...v1Template.blocks, { ...campus, restSec: 120 }] };
    const campusSession = {
      ...oldSession,
      warmup: [],
      blocks: [{ id: 'cb', kind: 'campus', name: 'Campus', restSec: 180, items: [
        { id: 'x', grade: null, result: 'fell', doneAt: 0, ladder: [1, 4, 6], side: 'L', reached: 1 },
        { id: 'y', grade: null, result: null, doneAt: null, ladder: [1, 4, 6], side: 'R', reached: null },
      ] }],
    };
    const state = coerceState({ version: 2, routines: [v2Template, edited], warmup: [], history: [campusSession], active: null, settings: {} })!;
    expect(state.routines[0].blocks.map((b) => b.name)).toEqual(['Hangboard', 'Hangboard', 'Campus', 'Warm-up', 'Limit']);
    expect(state.routines[1].blocks.map((b) => b.name)).toEqual(['Warm-up', 'Limit', 'Campus']);
    expect(state.warmup).toEqual([]);
    const [x, y] = state.history[0].blocks[0].items;
    expect(x.hits).toEqual([1, 4]);
    expect(y.hits).toEqual([]);
    expect('reached' in x).toBe(false);
  });

  it('turns Keep screen on off once when upgrading to version 4', () => {
    const old = coerceState({ version: 3, routines: [], warmup: [], history: [], active: null, settings: { keepAwake: true, volume: 0.5 } })!;
    expect(old.version).toBe(4);
    expect(old.settings.keepAwake).toBe(false);
    expect(old.settings.volume).toBe(0.5);
    const current = coerceState({ version: 4, routines: [], warmup: [], history: [], active: null, settings: { keepAwake: true } })!;
    expect(current.settings.keepAwake).toBe(true);
  });

  it('upgrades version 3: adds hangboard before campus on the untouched template only', () => {
    const campus = { id: 'c', kind: 'campus', name: 'Campus', count: 6, restSec: 180, targetGrade: null, ladders: [[1, 3, 5], [1, 4, 6], [1, 3, 6]] };
    const v3Template = { ...v1Template, blocks: [campus, ...v1Template.blocks] };
    const edited = { ...v3Template, id: 'r2', blocks: [campus, v1Template.blocks[0]] };
    const state = coerceState({ version: 3, routines: [v3Template, edited], warmup: [], history: [], active: null, settings: {} })!;
    const [hang15, hang20, ...rest] = state.routines[0].blocks;
    expect(hang15).toMatchObject({ kind: 'hang', edgeMm: 15, count: 4, restSec: 60 });
    expect(hang20).toMatchObject({ kind: 'hang', edgeMm: 20, count: 4, restSec: 60 });
    expect(rest.map((b) => b.id)).toEqual(['c', 'b1', 'b2']);
    expect(state.routines[1].blocks.map((b) => b.id)).toEqual(['c', 'b1']);
  });

  it('leaves version 4 routines alone', () => {
    const state = coerceState({ version: 4, routines: [v1Template], warmup: [], history: [], active: null, settings: {} })!;
    expect(state.routines[0].blocks).toHaveLength(2);
  });

  it('rejects things that are not a backup', () => {
    expect(coerceState({ hello: 'world' })).toBeNull();
    expect(coerceState({ version: 5, routines: [], history: [] })).toBeNull();
  });
});
