/**
 * The clock that drives a session: fires the alarm when a rest runs out,
 * plays the heads-up beep, and auto-closes idle sessions. It ticks while the
 * app is open and re-checks whenever the app comes back to the foreground.
 */
import { useEffect } from 'react';
import * as actions from './actions';
import * as alarm from './alarm';
import { describeRef, nextPending, shouldAutoClose } from './session';
import { appStore, createStore } from './store';

/** If we only notice the rest ended longer ago than this (app was asleep), skip the alarm. */
const RING_GRACE_MS = 60_000;
/**
 * Noticed later than this (the app was in the background or the phone was
 * locked), the alarm takes over the screen without sounding again: the
 * lock-screen track already beeped, or you're opening the app anyway.
 */
const LIVE_RING_MS = 2_000;
const TICK_MS = 250;

export const ringStore = createStore<alarm.AlarmMessage | null>(null);

let warnedFor: number | null = null;
let testTimeout: ReturnType<typeof setTimeout> | null = null;

export function tick(): void {
  const st = appStore.get();
  const session = st.active;
  if (!session) return;
  const t = Date.now();

  if (shouldAutoClose(session, t, st.settings.autoCloseMinutes)) {
    dismissRinging();
    actions.autoCloseSession();
    return;
  }

  const timer = session.timer;
  if (!timer) return;
  const remaining = timer.endsAt - t;

  if (remaining <= 0) {
    const next = nextPending(session);
    const message = { title: "Rest's up", detail: next ? `Next: ${describeRef(next)}` : 'Time to climb' };
    actions.timerElapsed();
    if (-remaining <= LIVE_RING_MS) startRinging(message, timer.endsAt);
    else if (-remaining <= RING_GRACE_MS) ringStore.set(message);
    else alarm.disarm();
    return;
  }

  const warnMs = st.settings.warningSec * 1000;
  if (st.settings.sound && warnMs > 0 && remaining <= warnMs && warnedFor !== timer.endsAt) {
    warnedFor = timer.endsAt;
    // Beep only if we caught the moment live and the lock-screen track isn't already beeping.
    if (remaining > warnMs - 1500 && !alarm.isArmedPlaying(timer.endsAt)) alarm.warn(st.settings);
  }
}

export function startRinging(message: alarm.AlarmMessage, endsAt: number | null): void {
  ringStore.set(message);
  alarm.ring(appStore.get().settings, message, endsAt);
}

export function dismissRinging(): void {
  if (testTimeout) {
    clearTimeout(testTimeout);
    testTimeout = null;
  }
  ringStore.set(null);
  alarm.stopAll();
}

/** Ring a test alarm after `delaySec`, the same way a rest would. Call from a tap. */
export function testAlarm(delaySec: number): void {
  dismissRinging();
  alarm.unlockAudio();
  const settings = appStore.get().settings;
  const endsAt = Date.now() + delaySec * 1000;
  alarm.armRest(endsAt, settings, { title: 'Test alarm', detail: `Rings in ${delaySec} seconds` });
  testTimeout = setTimeout(() => {
    testTimeout = null;
    startRinging({ title: 'Test alarm', detail: 'This is how the end of a rest sounds.' }, endsAt);
  }, delaySec * 1000);
}

/** Mount once at the app root. */
export function useEngine(): void {
  useEffect(() => {
    const id = setInterval(tick, TICK_MS);
    const onWake = () => tick();
    const onTap = () => alarm.unlockAudio();
    tick();
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('pageshow', onWake);
    window.addEventListener('pointerdown', onTap, { capture: true, passive: true });
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('pageshow', onWake);
      window.removeEventListener('pointerdown', onTap, { capture: true });
    };
  }, []);
}
