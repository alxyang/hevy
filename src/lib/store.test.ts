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
  it('upgrades version 1: campus on the untouched template, default warm-up, sessions without a checklist', () => {
    const custom = { ...v1Template, id: 'r2', name: 'Mine' };
    const state = coerceState({ version: 1, routines: [v1Template, custom], history: [oldSession], active: null, settings: {} })!;
    expect(state.version).toBe(2);
    expect(state.routines[0].blocks.map((b) => b.name)).toEqual(['Warm-up', 'Limit', 'Campus']);
    expect(state.routines[1].blocks.map((b) => b.name)).toEqual(['Warm-up', 'Limit']);
    expect(state.warmup.length).toBe(9);
    expect(state.history[0].warmup).toEqual([]);
    expect(state.history[0].blocks[0].items[0].result).toBe('sent');
  });

  it('leaves version 2 routines alone, even if campus was removed', () => {
    const state = coerceState({ version: 2, routines: [v1Template], warmup: [], history: [], active: null, settings: {} })!;
    expect(state.routines[0].blocks).toHaveLength(2);
    expect(state.warmup).toEqual([]);
  });

  it('rejects things that are not a backup', () => {
    expect(coerceState({ hello: 'world' })).toBeNull();
    expect(coerceState({ version: 3, routines: [], history: [] })).toBeNull();
  });
});
