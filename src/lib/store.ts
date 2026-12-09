import { useSyncExternalStore } from 'react';
import { campusBlock, DEFAULT_LADDERS, DEFAULT_SETTINGS, defaultWarmup, hangBlock, limitTemplate } from './defaults';
import type { AppState, Routine, RoutineBlock, Session, SessionItem } from './types';

export interface Store<T> {
  get(): T;
  set(next: T | ((s: T) => T)): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<T>(initial: T, onChange?: (state: T) => void): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(next) {
      const value = typeof next === 'function' ? (next as (s: T) => T)(state) : next;
      if (value === state) return;
      state = value;
      onChange?.(state);
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Subscribe a component to a slice of a store. The selector must return stable references. */
export function useStore<T, U>(store: Store<T>, selector: (s: T) => U): U {
  return useSyncExternalStore(store.subscribe, () => selector(store.get()));
}

const STORAGE_KEY = 'crux.state.v1';

export function freshState(): AppState {
  return {
    version: 4,
    routines: [limitTemplate()],
    warmup: defaultWarmup(),
    active: null,
    history: [],
    settings: DEFAULT_SETTINGS,
    notice: null,
  };
}

/** Campus attempts saved in version 2 stored the index of the last rung reached; now they store the rungs hit. */
function upgradeItem(item: SessionItem & { reached?: number | null }): SessionItem {
  if (!item.ladder || item.hits) return item;
  const { reached, ...rest } = item;
  return { ...rest, hits: reached == null ? [] : item.ladder.slice(0, reached + 1) };
}

/** Fill in what older sessions lack: the warm-up checklist and campus hits. */
function upgradeSession(session: Session): Session {
  return {
    ...session,
    warmup: Array.isArray(session.warmup) ? session.warmup : [],
    blocks: session.blocks.map((b) => ({ ...b, items: b.items.map(upgradeItem) })),
  };
}

const isWarmUp = (b?: RoutineBlock) => b?.name === 'Warm-up' && (!b.kind || b.kind === 'boulder') && b.count === 5 && b.restSec === 60;
const isLimit = (b?: RoutineBlock) => b?.name === 'Limit' && (!b.kind || b.kind === 'boulder') && b.count === 10 && b.restSec === 300;
const isDefaultCampus = (b?: RoutineBlock) =>
  b?.kind === 'campus' && b.name === 'Campus' && b.restSec === 180 && JSON.stringify(b.ladders) === JSON.stringify(DEFAULT_LADDERS);

/**
 * Bring an untouched starter template up to today's layout: hangboard
 * (15 mm, then 20 mm), campus, then warm-up and limit boulders. Routines you
 * have edited are left alone.
 */
function upgradeTemplate(routine: Routine, fromVersion: number): Routine {
  if (routine.name !== 'Limit bouldering') return routine;
  const blocks = routine.blocks;
  const [a, b, c] = blocks;
  const hangs = () => [hangBlock(15), hangBlock(20)];
  // Version 1: warm-up, limit.
  if (fromVersion === 1 && blocks.length === 2 && isWarmUp(a) && isLimit(b)) {
    return { ...routine, blocks: [...hangs(), campusBlock(), a, b] };
  }
  // Version 2: warm-up, limit, campus.
  if (fromVersion === 2 && blocks.length === 3 && isWarmUp(a) && isLimit(b) && isDefaultCampus(c)) {
    return { ...routine, blocks: [...hangs(), c, a, b] };
  }
  // Version 3: campus, warm-up, limit.
  if (fromVersion === 3 && blocks.length === 3 && isDefaultCampus(a) && isWarmUp(b) && isLimit(c)) {
    return { ...routine, blocks: [...hangs(), a, b, c] };
  }
  return routine;
}

/** Accept a parsed object as app state if it looks like one, filling in anything added since it was saved. */
export function coerceState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Omit<Partial<AppState>, 'version'> & { version?: number };
  const version = s.version;
  if ((version !== 1 && version !== 2 && version !== 3 && version !== 4) || !Array.isArray(s.routines) || !Array.isArray(s.history)) {
    return null;
  }
  return {
    version: 4,
    routines: version < 4 ? s.routines.map((r) => upgradeTemplate(r, version)) : s.routines,
    warmup: Array.isArray(s.warmup) ? s.warmup : defaultWarmup(),
    history: s.history.map(upgradeSession),
    active: s.active ? upgradeSession(s.active) : null,
    settings: {
      ...DEFAULT_SETTINGS,
      ...(s.settings ?? {}),
      // Keep screen on used to be on by default; version 4 turns it off once to save battery.
      ...(version < 4 ? { keepAwake: false } : {}),
    },
    notice: s.notice ?? null,
  };
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return coerceState(JSON.parse(raw)) ?? freshState();
  } catch {
    /* corrupt or unavailable storage: start fresh */
  }
  return freshState();
}

function save(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage full or unavailable */
  }
}

export const appStore = createStore<AppState>(load(), save);

export function useApp<U>(selector: (s: AppState) => U): U {
  return useStore(appStore, selector);
}
