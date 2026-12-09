import { useSyncExternalStore } from 'react';
import { campusBlock, DEFAULT_SETTINGS, defaultWarmup, limitTemplate } from './defaults';
import type { AppState, Routine, Session } from './types';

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
    version: 2,
    routines: [limitTemplate()],
    warmup: defaultWarmup(),
    active: null,
    history: [],
    settings: DEFAULT_SETTINGS,
    notice: null,
  };
}

/** Sessions saved before the warm-up checklist existed have none. */
function withWarmup(session: Session): Session {
  return Array.isArray(session.warmup) ? session : { ...session, warmup: [] };
}

/** Version 1's starter template, untouched, gets the campus block that version 2's template has. */
function addCampusToOldTemplate(routine: Routine): Routine {
  const [warm, limit, ...rest] = routine.blocks;
  const untouched =
    routine.name === 'Limit bouldering' &&
    rest.length === 0 &&
    warm?.name === 'Warm-up' && warm.count === 5 && warm.restSec === 60 &&
    limit?.name === 'Limit' && limit.count === 10 && limit.restSec === 300;
  return untouched ? { ...routine, blocks: [...routine.blocks, campusBlock()] } : routine;
}

/** Accept a parsed object as app state if it looks like one, filling in anything added since it was saved. */
export function coerceState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Omit<Partial<AppState>, 'version'> & { version?: number };
  if ((s.version !== 1 && s.version !== 2) || !Array.isArray(s.routines) || !Array.isArray(s.history)) return null;
  return {
    version: 2,
    routines: s.version === 1 ? s.routines.map(addCampusToOldTemplate) : s.routines,
    warmup: Array.isArray(s.warmup) ? s.warmup : defaultWarmup(),
    history: s.history.map(withWarmup),
    active: s.active ? withWarmup(s.active) : null,
    settings: { ...DEFAULT_SETTINGS, ...(s.settings ?? {}) },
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
