/**
 * Alarm sounds, generated as raw samples so the same beeps can be played live
 * through Web Audio or baked into a WAV file for the lock-screen alarm.
 */

export interface Tone {
  /** Start, in seconds from the beginning of the pattern. */
  at: number;
  dur: number;
  freq: number;
}

/** How long the end-of-rest alarm sounds: short, so it doesn't annoy the whole gym. */
export const ALARM_RING_SEC = 3;

/** One cycle of the end-of-rest alarm: beep-beep-BEEP, then a short pause. */
export const ALARM_CYCLE_SEC = 1.2;
const ALARM_CYCLE: Tone[] = [
  { at: 0, dur: 0.12, freq: 1480 },
  { at: 0.18, dur: 0.12, freq: 1480 },
  { at: 0.36, dur: 0.24, freq: 1976 },
];

/** As many whole alarm cycles as finish within `durationSec` (3 s: three beep-beep-BEEPs). */
export function alarmTones(durationSec: number): Tone[] {
  const cycleSound = patternLength(ALARM_CYCLE);
  const tones: Tone[] = [];
  for (let start = 0; start + cycleSound <= durationSec + 1e-9; start += ALARM_CYCLE_SEC) {
    for (const t of ALARM_CYCLE) tones.push({ ...t, at: start + t.at });
  }
  return tones;
}

/** Heads-up before the rest ends: two soft, lower beeps. */
export function warningTones(): Tone[] {
  return [
    { at: 0, dur: 0.15, freq: 988 },
    { at: 0.3, dur: 0.15, freq: 988 },
  ];
}

export function patternLength(tones: Tone[]): number {
  return tones.reduce((end, t) => Math.max(end, t.at + t.dur), 0);
}

const FADE_SEC = 0.004;

/**
 * Add the tones into `out` (samples in -1..1), starting `offsetSec` into it.
 * A touch of second harmonic makes small phone speakers sound louder.
 */
export function renderTones(out: Float32Array, sampleRate: number, tones: Tone[], offsetSec: number, amplitude: number): void {
  const fade = Math.max(1, Math.round(FADE_SEC * sampleRate));
  for (const tone of tones) {
    const start = Math.round((offsetSec + tone.at) * sampleRate);
    const length = Math.round(tone.dur * sampleRate);
    const harmonic = tone.freq * 2 < sampleRate * 0.45 ? 0.3 : 0;
    const norm = amplitude / (1 + harmonic);
    const w = (2 * Math.PI * tone.freq) / sampleRate;
    for (let n = 0; n < length; n++) {
      const i = start + n;
      if (i < 0 || i >= out.length) continue;
      const env = Math.min(1, n / fade, (length - 1 - n) / fade);
      const v = (Math.sin(w * n) + harmonic * Math.sin(2 * w * n)) * norm * Math.max(0, env);
      out[i] = Math.max(-1, Math.min(1, out[i] + v));
    }
  }
}

export interface RestWavOptions {
  /** Silence before the alarm starts: the rest itself. */
  silenceSec: number;
  /** Seconds before the end of the silence to play the heads-up beeps, or null for none. */
  warnBeforeSec: number | null;
  /** Length of the alarm after the silence. */
  alarmSec: number;
  /** 0..1 */
  volume: number;
  sampleRate?: number;
}

export const WAV_HEADER_BYTES = 44;

/**
 * A 16-bit mono PCM WAV: `silenceSec` of silence (with optional heads-up
 * beeps near its end) followed by `alarmSec` of alarm. Played from the moment
 * a rest starts, the media player itself sounds the alarm on time, even when
 * the phone is locked and the page's JavaScript is paused.
 */
export function buildRestWav(opts: RestWavOptions): ArrayBuffer {
  const sampleRate = opts.sampleRate ?? 8000;
  const silenceSec = Math.max(0, opts.silenceSec);
  const silence = Math.round(silenceSec * sampleRate);
  const alarmLength = Math.round(opts.alarmSec * sampleRate);
  const total = silence + alarmLength;
  const dataBytes = total * 2;
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataBytes);
  writeWavHeader(new DataView(buffer), sampleRate, dataBytes);
  const samples = new Int16Array(buffer, WAV_HEADER_BYTES, total);
  const amplitude = Math.max(0, Math.min(1, opts.volume)) * 0.9;

  if (opts.warnBeforeSec !== null && opts.warnBeforeSec > 0 && opts.warnBeforeSec < silenceSec) {
    const tones = warningTones();
    const start = Math.round((silenceSec - opts.warnBeforeSec) * sampleRate);
    const chunk = new Float32Array(Math.ceil(patternLength(tones) * sampleRate) + 1);
    renderTones(chunk, sampleRate, tones, 0, amplitude * 0.6);
    copyInto(samples, chunk, start);
  }

  const alarm = new Float32Array(alarmLength);
  renderTones(alarm, sampleRate, alarmTones(opts.alarmSec), 0, amplitude);
  copyInto(samples, alarm, silence);
  return buffer;
}

function copyInto(target: Int16Array, source: Float32Array, offset: number): void {
  for (let i = 0; i < source.length; i++) {
    const j = offset + i;
    if (j < 0 || j >= target.length) continue;
    target[j] = Math.round(source[i] * 32767);
  }
}

function writeWavHeader(view: DataView, sampleRate: number, dataBytes: number): void {
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);
}
