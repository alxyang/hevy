import { useEffect, type JSX } from 'react';
import * as actions from '../lib/actions';
import type { AlarmMessage } from '../lib/alarm';
import { useNow, navigate, type Tab } from '../lib/hooks';
import { describeRef, nextPending } from '../lib/session';
import { createStore, useStore } from '../lib/store';
import { formatCountdown, formatElapsed } from '../lib/time';
import type { Session } from '../lib/types';
import { ClimbIcon, HistoryIcon, ListIcon, SettingsIcon } from './Icons';

/** Whether the rest countdown is full screen; kept for the following rests too. */
const fullScreenTimer = createStore(false);

/** Countdown for the running rest, shown on every tab. Tap the time for a full-screen view. */
export function RestBar({ session }: { session: Session }) {
  const now = useNow(200);
  const expanded = useStore(fullScreenTimer, (v) => v);
  const setExpanded = fullScreenTimer.set;
  const timer = session.timer;
  if (!timer) return null;
  const total = Math.max(1, timer.endsAt - timer.startedAt);
  // `now` can lag up to a tick behind a just-started rest; never show more than the rest itself.
  const remaining = Math.min(total, Math.max(0, timer.endsAt - now));
  const next = nextPending(session);
  const controls = (
    <div className="rest-controls">
      <button className="btn" onClick={() => actions.adjustTimer(-15)}>
        −15s
      </button>
      <button className="btn" onClick={() => actions.adjustTimer(15)}>
        +15s
      </button>
      <button className="btn" onClick={actions.skipTimer}>
        Skip
      </button>
    </div>
  );

  if (expanded) {
    return (
      <div className="rest-full" role="timer" aria-live="off">
        <button className="rest-full-close btn" onClick={() => setExpanded(false)}>
          Minimize
        </button>
        <div className="rest-full-label">Rest · {timer.blockName}</div>
        <div className="rest-full-time">{formatCountdown(remaining)}</div>
        {next && <div className="rest-full-next">Next: {describeRef(next)}</div>}
        <div className="rest-progress big">
          <div style={{ transform: `scaleX(${remaining / total})` }} />
        </div>
        {controls}
      </div>
    );
  }

  return (
    <div className="rest-bar" role="timer" aria-live="off">
      <div className="rest-progress">
        <div style={{ transform: `scaleX(${remaining / total})` }} />
      </div>
      <button className="rest-bar-main" onClick={() => setExpanded(true)} aria-label="Show timer full screen">
        <span className="rest-bar-time">{formatCountdown(remaining)}</span>
        <span className="rest-bar-text">
          <span>Rest · {timer.blockName}</span>
          {next && <span className="muted">Next: {describeRef(next)}</span>}
        </span>
      </button>
      {controls}
    </div>
  );
}

/** Reminder that a session is running, on the other tabs. */
export function ActivePill({ session }: { session: Session }) {
  const now = useNow(1000);
  return (
    <button className="active-pill" onClick={() => navigate('climb')}>
      <span className="live-dot" /> {session.name} · {formatElapsed(now - session.startedAt)}
      <span className="active-pill-go">Resume ›</span>
    </button>
  );
}

export function AlarmOverlay({ message, onDismiss }: { message: AlarmMessage; onDismiss: () => void }) {
  return (
    <div className="alarm" role="alertdialog" aria-label={message.title} onClick={onDismiss}>
      <div className="alarm-title">{message.title}</div>
      <div className="alarm-detail">{message.detail}</div>
      <button className="btn btn-alarm" autoFocus onClick={onDismiss}>
        Let's go
      </button>
    </div>
  );
}

export function NoticeBanner({ text }: { text: string }) {
  useEffect(() => {
    const id = setTimeout(actions.clearNotice, 12_000);
    return () => clearTimeout(id);
  }, [text]);
  return (
    <button className="notice" onClick={actions.clearNotice}>
      {text} <span className="muted">Dismiss</span>
    </button>
  );
}

const TABS: Array<{ tab: Tab; label: string; Icon: () => JSX.Element }> = [
  { tab: 'climb', label: 'Climb', Icon: ClimbIcon },
  { tab: 'routines', label: 'Routines', Icon: ListIcon },
  { tab: 'history', label: 'History', Icon: HistoryIcon },
  { tab: 'settings', label: 'Settings', Icon: SettingsIcon },
];

export function TabBar({ current, live }: { current: Tab; live: boolean }) {
  return (
    <nav className="tabbar">
      {TABS.map(({ tab, label, Icon }) => (
        <button
          key={tab}
          className={`tab ${tab === current ? 'on' : ''}`}
          aria-current={tab === current ? 'page' : undefined}
          onClick={() => navigate(tab)}
        >
          <Icon />
          <span>{label}</span>
          {tab === 'climb' && live && <span className="tab-dot" />}
        </button>
      ))}
    </nav>
  );
}
