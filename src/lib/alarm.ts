/**
 * Everything that makes noise or buzzes.
 *
 * Two ways to sound the end-of-rest alarm:
 *
 * - Lock-screen alarm (default): when a rest starts we play a generated WAV
 *   that is silent for the length of the rest and then beeps. The phone's
 *   media player keeps playing it with the screen locked, so the alarm fires
 *   on time even though the page's JavaScript is paused. It also ignores the
 *   iPhone silent switch. The catch: like any media, it pauses music playing
 *   from another app.
 * - Otherwise the page beeps through Web Audio when the timer runs out. That
 *   mixes with music, but only works while the app is on screen, and the
 *   iPhone silent switch mutes it.
 */
import type { Settings } from './types';
import { ALARM_CYCLE_SEC, alarmTones, buildRestWav, patternLength, renderTones, warningTones } from './tones';

type AlarmPrefs = Pick<Settings, 'sound' | 'volume' | 'lockScreenAlarm' | 'vibrate' | 'notifications' | 'warningSec'>;

export interface AlarmMessage {
  title: string;
  detail: string;
}

/** Length of the beeping baked into the lock-screen track. */
const MEDIA_ALARM_SEC = 30;
/** How long the live (Web Audio) alarm rings before giving up. */
const LIVE_ALARM_SEC = 30;
const VIBRATION = Array.from({ length: 6 }, () => [400, 150, 400, 150, 400, 700]).flat();

let ctx: AudioContext | null = null;
let media: HTMLAudioElement | null = null;
let mediaUrl: string | null = null;
let armed: { endsAt: number; silenceSec: number } | null = null;
let ringSource: AudioBufferSourceNode | null = null;

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

function audioContext(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

function mediaElement(): HTMLAudioElement {
  if (!media) {
    media = new Audio();
    media.preload = 'auto';
    media.setAttribute('playsinline', '');
  }
  return media;
}

function setAudioSessionType(type: 'auto' | 'playback'): void {
  const session = (navigator as AudioSessionNavigator).audioSession;
  if (session) {
    try {
      session.type = type;
    } catch {
      /* not supported */
    }
  }
}

/**
 * Browsers only allow sound after a tap. Call this from any tap handler; it
 * is cheap to call repeatedly.
 */
export function unlockAudio(): void {
  const c = audioContext();
  if (!c) return;
  if (c.state !== 'running') c.resume().catch(() => {});
  // iOS needs a sound actually started inside the gesture.
  const src = c.createBufferSource();
  src.buffer = c.createBuffer(1, 1, c.sampleRate);
  src.connect(c.destination);
  src.start(0);
}

/**
 * Start the lock-screen track for a rest ending at `endsAt`. Must be called
 * synchronously inside a tap handler, or the browser blocks playback.
 */
export function armRest(endsAt: number, prefs: AlarmPrefs, message: AlarmMessage): void {
  disarm();
  if (!prefs.sound || !prefs.lockScreenAlarm) return;
  const silenceSec = (endsAt - Date.now()) / 1000;
  if (silenceSec <= 0) return;

  const warnBeforeSec = prefs.warningSec > 0 && prefs.warningSec < silenceSec - 1 ? prefs.warningSec : null;
  const wav = buildRestWav({ silenceSec, warnBeforeSec, alarmSec: MEDIA_ALARM_SEC, volume: prefs.volume });
  mediaUrl = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
  const el = mediaElement();
  el.src = mediaUrl;
  armed = { endsAt, silenceSec };
  setAudioSessionType('playback');
  el.play().catch(() => {
    // Blocked or failed: the live alarm takes over when the timer ends.
    if (armed?.endsAt === endsAt) armed = null;
  });
  setNowPlaying(message);
}

/** Stop and forget the lock-screen track. */
export function disarm(): void {
  armed = null;
  if (media) {
    media.pause();
    media.removeAttribute('src');
    media.load();
  }
  if (mediaUrl) {
    URL.revokeObjectURL(mediaUrl);
    mediaUrl = null;
  }
  setNowPlaying(null);
  setAudioSessionType('auto');
}

/** True while the lock-screen track for this rest is playing (so it handles the beeps). */
export function isArmedPlaying(endsAt: number): boolean {
  return armed?.endsAt === endsAt && !!media && !media.paused;
}

/** True if the lock-screen track for this rest got to (or past) its alarm. */
function mediaReachedAlarm(endsAt: number): boolean {
  if (!armed || armed.endsAt !== endsAt || !media) return false;
  return media.currentTime >= armed.silenceSec - 1 && (!media.paused || media.ended);
}

/** Sound the end-of-rest alarm: beeps (unless the lock-screen track already is), buzz, notification. */
export function ring(prefs: AlarmPrefs, message: AlarmMessage, endsAt: number | null): void {
  stopLiveRing();
  const handledByMedia = endsAt !== null && mediaReachedAlarm(endsAt);
  if (prefs.sound && !handledByMedia) startLiveRing(prefs.volume);
  if (prefs.vibrate && typeof navigator.vibrate === 'function') navigator.vibrate(VIBRATION);
  if (prefs.notifications && document.visibilityState !== 'visible') void notify(message);
}

/** Silence everything. */
export function stopAll(): void {
  stopLiveRing();
  disarm();
  if (typeof navigator.vibrate === 'function') navigator.vibrate(0);
}

/** The heads-up beeps a few seconds before the rest ends (live mode). */
export function warn(prefs: AlarmPrefs): void {
  if (!prefs.sound) return;
  const tones = warningTones();
  playBuffer(tones, patternLength(tones) + 0.05, prefs.volume * 0.6, false);
}

function startLiveRing(volume: number): void {
  const c = audioContext();
  if (!c) return;
  if (c.state !== 'running') c.resume().catch(() => {});
  ringSource = playBuffer(alarmTones(ALARM_CYCLE_SEC), ALARM_CYCLE_SEC, volume, true);
  ringSource?.stop(c.currentTime + LIVE_ALARM_SEC);
}

function stopLiveRing(): void {
  if (!ringSource) return;
  try {
    ringSource.stop();
  } catch {
    /* already stopped */
  }
  ringSource.disconnect();
  ringSource = null;
}

function playBuffer(tones: ReturnType<typeof warningTones>, lengthSec: number, volume: number, loop: boolean) {
  const c = audioContext();
  if (!c) return null;
  const buffer = c.createBuffer(1, Math.ceil(lengthSec * c.sampleRate), c.sampleRate);
  const data = new Float32Array(buffer.length);
  renderTones(data, c.sampleRate, tones, 0, Math.max(0, Math.min(1, volume)) * 0.9);
  buffer.copyToChannel(data, 0);
  const src = c.createBufferSource();
  src.buffer = buffer;
  src.loop = loop;
  src.connect(c.destination);
  src.start();
  return src;
}

function setNowPlaying(message: AlarmMessage | null): void {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = message
      ? new MediaMetadata({
          title: message.title,
          artist: message.detail,
          album: 'Crux',
          artwork: [{ src: new URL('icons/icon-512.png', document.baseURI).href, sizes: '512x512', type: 'image/png' }],
        })
      : null;
  } catch {
    /* MediaMetadata unsupported */
  }
}

async function notify(message: AlarmMessage): Promise<void> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const options = {
    body: message.detail,
    tag: 'crux-rest',
    renotify: true,
    requireInteraction: true,
    icon: new URL('icons/icon-192.png', document.baseURI).href,
  } as NotificationOptions;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(message.title, options);
      return;
    }
  } catch {
    /* fall through */
  }
  try {
    new Notification(message.title, options);
  } catch {
    /* not allowed outside a service worker on this platform */
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  return (await Notification.requestPermission()) === 'granted';
}

export const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
export const canNotify = typeof window !== 'undefined' && 'Notification' in window;
