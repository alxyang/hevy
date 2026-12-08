/** Countdown style "m:ss", rounding up so a timer shows 0:00 only when it is done. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return formatSeconds(total);
}

/** "m:ss" for a whole number of seconds, "h:mm:ss" past an hour. */
export function formatSeconds(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Stopwatch style for elapsed time, e.g. "42:07" or "1:03:12". */
export function formatElapsed(ms: number): string {
  return formatSeconds(ms / 1000);
}

/** Human duration, e.g. "1h 23m" or "45m". */
export function formatDuration(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function formatRest(sec: number): string {
  if (sec <= 0) return 'No rest';
  return formatSeconds(sec);
}

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
