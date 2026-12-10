import { describe, expect, it } from 'vitest';
import { ALARM_RING_SEC, alarmTones, buildRestWav, WAV_HEADER_BYTES } from './tones';
import { gradeScore, hardestGrade } from './grades';
import { formatCountdown, formatDuration } from './time';

describe('rest WAV', () => {
  const sampleRate = 8000;
  const wav = buildRestWav({ silenceSec: 60, warnBeforeSec: 10, alarmSec: ALARM_RING_SEC, volume: 1, sampleRate });
  const view = new DataView(wav);
  const samples = new Int16Array(wav, WAV_HEADER_BYTES);
  const text = (offset: number) => String.fromCharCode(...new Uint8Array(wav, offset, 4));
  const loudestIn = (fromSec: number, toSec: number) => {
    let max = 0;
    for (let i = Math.round(fromSec * sampleRate); i < Math.round(toSec * sampleRate); i++) max = Math.max(max, Math.abs(samples[i]));
    return max;
  };

  it('has a valid 16-bit mono PCM header', () => {
    expect(text(0)).toBe('RIFF');
    expect(text(8)).toBe('WAVE');
    expect(text(36)).toBe('data');
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(sampleRate);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(63 * sampleRate * 2);
    expect(view.getUint32(4, true)).toBe(wav.byteLength - 8);
  });

  it('is silent during the rest except for the heads-up beeps', () => {
    expect(loudestIn(0, 49.9)).toBe(0);
    expect(loudestIn(50, 50.5)).toBeGreaterThan(5000);
    expect(loudestIn(50.6, 59.99)).toBe(0);
  });

  it('beeps loudly for 3 seconds once the rest is over, then the track ends', () => {
    expect(loudestIn(60, 60.5)).toBeGreaterThan(20000);
    expect(loudestIn(62.4, 63)).toBeGreaterThan(20000);
    expect(samples.length).toBe(63 * sampleRate);
  });

  it('skips the heads-up when it would not fit', () => {
    const short = buildRestWav({ silenceSec: 5, warnBeforeSec: 10, alarmSec: 2, volume: 1, sampleRate });
    const s = new Int16Array(short, WAV_HEADER_BYTES);
    expect(s.slice(0, 5 * sampleRate).every((v) => v === 0)).toBe(true);
  });

  it('repeats the alarm pattern for the whole duration', () => {
    expect(alarmTones(6)).toHaveLength(15);
    const ring = alarmTones(ALARM_RING_SEC);
    expect(ring).toHaveLength(9);
    expect(Math.max(...ring.map((t) => t.at + t.dur))).toBeCloseTo(3, 5);
  });
});

describe('grades', () => {
  it('orders V and Font grades on one scale', () => {
    expect(gradeScore('VB')).toBeLessThan(gradeScore('V0'));
    expect(gradeScore('V10')).toBeGreaterThan(gradeScore('V9'));
    expect(gradeScore('7A')).toBeGreaterThan(gradeScore('6C+'));
    expect(hardestGrade(['V3', null, 'V11', 'V4'])).toBe('V11');
    expect(hardestGrade([null])).toBeNull();
  });
});

describe('time formatting', () => {
  it('rounds countdowns up and formats durations', () => {
    expect(formatCountdown(299_001)).toBe('5:00');
    expect(formatCountdown(59_000)).toBe('0:59');
    expect(formatCountdown(-5)).toBe('0:00');
    expect(formatDuration(83 * 60_000)).toBe('1h 23m');
    expect(formatDuration(45 * 60_000)).toBe('45m');
  });
});
