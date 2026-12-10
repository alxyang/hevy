import { useRef, useState, type ReactNode } from 'react';
import * as actions from '../lib/actions';
import { canNotify, canVibrate, requestNotificationPermission } from '../lib/alarm';
import { testAlarm } from '../lib/engine';
import { isIOS } from '../lib/hooks';
import { useApp } from '../lib/store';
import type { GradeSystem } from '../lib/types';
import { ConfirmSheet, type ConfirmRequest } from './Sheet';

const WARNING_OPTIONS = [0, 5, 10, 15, 30];
const AUTO_CLOSE_OPTIONS = [30, 60, 90, 120, 180, 240, 0];
const TEST_DELAY_SEC = 10;

function Toggle({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className={`setting ${disabled ? 'disabled' : ''}`}>
      <span className="setting-text">
        <span>{label}</span>
        {description && <span className="muted small">{description}</span>}
      </span>
      <input type="checkbox" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function SettingsScreen() {
  const settings = useApp((s) => s.settings);
  const resting = useApp((s) => s.active?.timer != null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const set = actions.updateSettings;

  const toggleNotifications = async (on: boolean) => {
    if (!on) return set({ notifications: false });
    const granted = await requestNotificationPermission();
    set({ notifications: granted });
    if (!granted) setMessage('Notifications are blocked. Allow them for this app in your phone settings.');
  };

  const exportBackup = async () => {
    const json = actions.exportData();
    const name = `crux-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Crux backup' });
        return;
      } catch {
        /* cancelled: fall back to a download */
      }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const importBackup = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setConfirm({
      title: 'Replace all data?',
      message: 'Your routines, history and settings will be replaced with the backup.',
      confirmLabel: 'Replace',
      danger: true,
      onConfirm: () => setMessage(actions.importData(text) ? 'Backup restored.' : "That file isn't a Crux backup."),
    });
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>Settings</h1>
      </header>

      {message && (
        <button className="notice" onClick={() => setMessage(null)}>
          {message} <span className="muted">Dismiss</span>
        </button>
      )}

      <h2 className="section-title">Rest alarm</h2>
      <div className="card settings-card">
        <Toggle label="Sound" checked={settings.sound} onChange={(sound) => set({ sound })} />
        <label className={`setting ${settings.sound ? '' : 'disabled'}`}>
          <span className="setting-text">
            <span>Volume</span>
            {isIOS && <span className="muted small">Also follows your phone's media volume.</span>}
          </span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={settings.volume}
            disabled={!settings.sound}
            onChange={(e) => set({ volume: Number(e.target.value) })}
          />
        </label>
        <Toggle
          label="Lock-screen alarm"
          checked={settings.lockScreenAlarm}
          disabled={!settings.sound}
          onChange={(lockScreenAlarm) => set({ lockScreenAlarm })}
          description={
            settings.lockScreenAlarm
              ? 'Rings even with the screen locked or the silent switch on. While resting it plays as media, so it pauses music from other apps.'
              : 'Off: beeps only while Crux is on screen, mixes with your music, and the silent switch can mute it.'
          }
        />
        <div className={`setting ${settings.sound ? '' : 'disabled'}`}>
          <span className="setting-text">
            <span>Heads-up beep</span>
            <span className="muted small">Two short beeps before the rest ends.</span>
          </span>
        </div>
        <div className="chip-row">
          {WARNING_OPTIONS.map((sec) => (
            <button
              key={sec}
              className={`chip ${settings.warningSec === sec ? 'on' : ''}`}
              disabled={!settings.sound}
              onClick={() => set({ warningSec: sec })}
            >
              {sec === 0 ? 'Off' : `${sec}s before`}
            </button>
          ))}
        </div>
        <Toggle
          label="Vibrate"
          checked={settings.vibrate && canVibrate}
          disabled={!canVibrate}
          onChange={(vibrate) => set({ vibrate })}
          description={canVibrate ? undefined : 'Not supported by this browser (iPhone web apps can’t vibrate).'}
        />
        <Toggle
          label="Notification"
          checked={settings.notifications}
          disabled={!canNotify}
          onChange={(on) => void toggleNotifications(on)}
          description={
            canNotify
              ? 'Also shows a notification if the rest ends while you are in another app.'
              : isIOS
                ? 'Add Crux to your home screen to allow notifications.'
                : 'Not supported by this browser.'
          }
        />
        <button className="btn btn-block" disabled={resting} onClick={() => testAlarm(TEST_DELAY_SEC)}>
          Test alarm (rings in {TEST_DELAY_SEC}s)
        </button>
        <p className="muted small">
          {resting
            ? 'Available when no rest timer is running.'
            : settings.lockScreenAlarm && settings.sound
              ? 'Tip: lock your phone right after tapping to check it rings from the lock screen.'
              : 'Keep Crux on screen: with the lock-screen alarm off, a locked phone stays silent.'}
        </p>
      </div>

      <h2 className="section-title">Session</h2>
      <div className="card settings-card">
        <Toggle
          label="Keep screen on during rests"
          checked={settings.keepAwake}
          onChange={(keepAwake) => set({ keepAwake })}
          description="The phone stays awake while a rest counts down, so “Rest's up” takes over the screen when it rings. It can lock while you climb. Uses more battery; the alarm rings with the phone locked either way."
        />
        <div className="setting">
          <span className="setting-text">
            <span>Auto-close idle sessions</span>
            <span className="muted small">Saves and closes a session after this long with nothing logged.</span>
          </span>
        </div>
        <div className="chip-row">
          {AUTO_CLOSE_OPTIONS.map((min) => (
            <button
              key={min}
              className={`chip ${settings.autoCloseMinutes === min ? 'on' : ''}`}
              onClick={() => set({ autoCloseMinutes: min })}
            >
              {min === 0 ? 'Never' : min < 60 ? `${min} min` : `${min / 60} h`}
            </button>
          ))}
        </div>
      </div>

      <h2 className="section-title">Grades</h2>
      <div className="card settings-card">
        <div className="segmented">
          {(['v', 'font'] as GradeSystem[]).map((g) => (
            <button key={g} className={settings.gradeSystem === g ? 'on' : ''} onClick={() => set({ gradeSystem: g })}>
              {g === 'v' ? 'V-scale (V0–V17)' : 'Font (4–9A)'}
            </button>
          ))}
        </div>
      </div>

      <h2 className="section-title">Data</h2>
      <div className="card settings-card">
        <p className="muted small">Everything is stored on this phone only. Export a backup now and then.</p>
        <div className="card-actions">
          <button className="btn" onClick={() => void exportBackup()}>
            Export backup
          </button>
          <button className="btn" onClick={() => fileInput.current?.click()}>
            Import backup
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              void importBackup(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
        <button
          className="btn btn-block btn-ghost-danger"
          onClick={() =>
            setConfirm({
              title: 'Erase everything?',
              message: 'All routines, sessions and settings on this phone will be deleted.',
              confirmLabel: 'Erase',
              danger: true,
              onConfirm: actions.resetAll,
            })
          }
        >
          Erase all data
        </button>
      </div>

      <p className="muted small center">
        Crux · version of{' '}
        {new Date(__BUILD_TIME__).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
      </p>
      {confirm && <ConfirmSheet request={confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}
