import { newId } from './id';
import type { Routine, RoutineBlock, Settings, WarmupExercise } from './types';

export const DEFAULT_SETTINGS: Settings = {
  gradeSystem: 'v',
  autoCloseMinutes: 120,
  sound: true,
  volume: 1,
  lockScreenAlarm: true,
  vibrate: true,
  notifications: false,
  keepAwake: false,
  warningSec: 10,
};

export const DEFAULT_LADDERS = [
  [1, 3, 5],
  [1, 4, 6],
  [1, 3, 6],
];

/** Hangboard: 4 sets on one edge, 1:00 rest between sets. */
export function hangBlock(edgeMm: number, sets = 4): RoutineBlock {
  return { id: newId(), kind: 'hang', name: 'Hangboard', edgeMm, count: sets, restSec: 60, targetGrade: null };
}

/** Campus: 1-3-5, 1-4-6, 1-3-6, each leading left then right, 3:00 rest after both sides. */
export function campusBlock(ladders: number[][] = DEFAULT_LADDERS): RoutineBlock {
  return {
    id: newId(),
    kind: 'campus',
    name: 'Campus',
    count: ladders.length * 2,
    restSec: 180,
    targetGrade: null,
    ladders: ladders.map((l) => [...l]),
  };
}

/**
 * The starter template: hangboard (4 sets on 15 mm, then 4 on 20 mm, 1:00
 * rest), campus, then 5 warm-up boulders (1:00 rest) and 10 limit boulders
 * (5:00 rest).
 */
export function limitTemplate(now = Date.now()): Routine {
  return {
    id: newId(),
    name: 'Limit bouldering',
    updatedAt: now,
    blocks: [
      hangBlock(15),
      hangBlock(20),
      campusBlock(),
      { id: newId(), name: 'Warm-up', count: 5, restSec: 60, targetGrade: null },
      { id: newId(), name: 'Limit', count: 10, restSec: 300, targetGrade: null },
    ],
  };
}

/** The default warm-up checklist: one set of each. */
export function defaultWarmup(): WarmupExercise[] {
  return [
    'Scapular pulls · 10',
    'Cat-cow · 30 sec',
    'Cobra pose · 30 sec',
    'Wrist stretch · 30 sec',
    'Hamstring stretch, floor',
    'Hamstring stretch, standing',
    'Finger curls',
    'Side-to-side squats',
    'Arm circles, opposite directions',
  ].map((text) => ({ id: newId(), text }));
}
