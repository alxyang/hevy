import { useSyncExternalStore } from 'react';
import { DEFAULT_SETTINGS, limitTemplate } from './defaults';
import type { AppState } from './types';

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
  return { version: 1, routines: [limitTemplate()], active: null, history: [], settings: DEFAULT_SETTINGS, notice: null };
}

/** Accept a parsed object as app state if it looks like one, filling in new settings. */
export function coerceState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<AppState>;
  if (s.version !== 1 || !Array.isArray(s.routines) || !Array.isArray(s.history)) return null;
  return {
    version: 1,
    routines: s.routines,
    history: s.history,
    active: s.active ?? null,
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
