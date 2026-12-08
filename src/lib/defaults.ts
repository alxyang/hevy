import { newId } from './id';
import type { Routine, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  gradeSystem: 'v',
  autoCloseMinutes: 120,
  sound: true,
  volume: 1,
  lockScreenAlarm: true,
  vibrate: true,
  notifications: false,
  keepAwake: true,
  warningSec: 10,
};

/** The starter template: 5 warm-ups with 1:00 rest, then 10 limit boulders with 5:00 rest. */
export function limitTemplate(now = Date.now()): Routine {
  return {
    id: newId(),
    name: 'Limit bouldering',
    updatedAt: now,
    blocks: [
      { id: newId(), name: 'Warm-up', count: 5, restSec: 60, targetGrade: null },
      { id: newId(), name: 'Limit', count: 10, restSec: 300, targetGrade: null },
    ],
  };
}
