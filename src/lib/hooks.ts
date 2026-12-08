import { useEffect, useState, useSyncExternalStore } from 'react';

/** Current time, refreshed every `intervalMs`. */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Keep the screen on while `enabled`, re-acquiring the lock when the app comes back. */
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || (sentinel && !sentinel.released)) return;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) void lock.release();
        else sentinel = lock;
      } catch {
        /* denied, e.g. low battery mode */
      }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', acquire);
      void sentinel?.release().catch(() => {});
    };
  }, [enabled]);
}

export type Tab = 'climb' | 'routines' | 'history' | 'settings';
export interface Route {
  tab: Tab;
  id: string | null;
}

const TABS: Tab[] = ['climb', 'routines', 'history', 'settings'];

export function parseRoute(hash: string): Route {
  const [tab, id] = hash.replace(/^#\/?/, '').split('/');
  return TABS.includes(tab as Tab) ? { tab: tab as Tab, id: id ? decodeURIComponent(id) : null } : { tab: 'climb', id: null };
}

export function navigate(tab: Tab, id?: string): void {
  location.hash = id ? `/${tab}/${encodeURIComponent(id)}` : `/${tab}`;
}

function subscribeHash(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribeHash, () => location.hash);
  // parseRoute is cheap; components only use the fields.
  return parseRoute(hash);
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);
