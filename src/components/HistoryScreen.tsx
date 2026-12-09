import { useState } from 'react';
import * as actions from '../lib/actions';
import { navigate } from '../lib/hooks';
import {
  blockTitle,
  boulderItems,
  campusLabel,
  formatLadder,
  isCampus,
  isHang,
  isSend,
  pyramid,
  rungsHit,
  sessionStats,
  sideName,
} from '../lib/session';
import { useApp } from '../lib/store';
import { formatDate, formatDuration, formatTime } from '../lib/time';
import type { Session } from '../lib/types';
import { BackIcon } from './Icons';
import { Pyramid } from './Pyramid';
import { ConfirmSheet } from './Sheet';

const DAY = 24 * 60 * 60 * 1000;

export function HistoryScreen({ id }: { id: string | null }) {
  return id ? <SessionDetail id={id} /> : <HistoryList />;
}

function HistoryList() {
  const history = useApp((s) => s.history);
  // Computed once per render; history only changes when a session is saved or deleted.
  const [now] = useState(() => Date.now());
  const recent = history.filter((s) => s.startedAt >= now - 30 * DAY);
  const week = history.filter((s) => s.startedAt >= now - 7 * DAY);
  const recentItems = recent.flatMap(boulderItems);

  return (
    <div className="page">
      <header className="page-head">
        <h1>History</h1>
      </header>
      {history.length === 0 ? (
        <div className="card muted">Finished sessions show up here.</div>
      ) : (
        <>
          <div className="stat-grid">
            <Stat label="Sessions this week" value={week.length} />
            <Stat label="Sends, last 30 days" value={recentItems.filter(isSend).length} />
          </div>
          <section className="card">
            <h2 className="card-title">Pyramid · last 30 days</h2>
            <Pyramid rows={pyramid(recentItems)} />
          </section>
          <h2 className="section-title">Sessions</h2>
          {history.map((s) => (
            <SessionRow key={s.id} session={s} />
          ))}
        </>
      )}
    </div>
  );
}

function SessionRow({ session }: { session: Session }) {
  const stats = sessionStats(session);
  return (
    <button className="card card-button" onClick={() => navigate('history', session.id)}>
      <div className="row-between">
        <span className="card-title">{session.name}</span>
        <span className="muted small">{formatDate(session.startedAt)}</span>
      </div>
      <div className="muted small">
        {formatDuration(stats.durationMs)} · {stats.boulders} boulders · {stats.sends} sends
        {stats.topSend ? ` · top ${stats.topSend}` : ''}
        {session.endReason === 'auto-closed' ? ' · auto-closed' : ''}
      </div>
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function SessionDetail({ id }: { id: string }) {
  const session = useApp((s) => s.history.find((h) => h.id === id) ?? null);
  const [confirming, setConfirming] = useState(false);
  if (!session) {
    return (
      <div className="page">
        <p className="muted">Session not found.</p>
        <button className="btn" onClick={() => navigate('history')}>
          Back to history
        </button>
      </div>
    );
  }
  const stats = sessionStats(session);
  return (
    <div className="page">
      <header className="page-head">
        <button className="icon-btn" aria-label="Back" onClick={() => navigate('history')}>
          <BackIcon />
        </button>
        <h1>{session.name}</h1>
        <span />
      </header>
      <p className="muted small">
        {formatDate(session.startedAt)} · {formatTime(session.startedAt)}–{formatTime(session.endedAt ?? session.startedAt)}
        {session.endReason === 'auto-closed' && <span className="badge">Auto-closed</span>}
      </p>
      <div className="stat-grid four">
        <Stat label="Time" value={formatDuration(stats.durationMs)} />
        <Stat label="Boulders" value={stats.boulders} />
        <Stat label="Sends" value={stats.sends} />
        <Stat label="Top send" value={stats.topSend ?? '–'} />
      </div>
      {session.warmup.length > 0 && (
        <p className="muted small">
          Warm-up checklist: {session.warmup.filter((w) => w.done).length} of {session.warmup.length} done
        </p>
      )}
      {stats.boulders > 0 && (
        <section className="card">
          <h2 className="card-title">Pyramid</h2>
          <Pyramid rows={pyramid(boulderItems(session))} />
        </section>
      )}
      {session.blocks.map((b) =>
        isCampus(b) ? (
          <section key={b.id} className="card">
            <h2 className="card-title">{b.name}</h2>
            <ul className="log-list campus-log">
              {b.items.map((item) => (
                <li key={item.id} className="log-item">
                  <span className="log-grade">{formatLadder(item.ladder ?? [])}</span>
                  <span className="muted">{sideName(item.side)}</span>
                  <span className={`log-result ${item.result ?? ''}`}>
                    {campusLabel(item)}
                    {item.result === 'fell' && <span className="muted"> · hit {formatLadder(rungsHit(item))}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : isHang(b) ? (
          <section key={b.id} className="card">
            <h2 className="card-title">{blockTitle(b)}</h2>
            <ol className="log-list">
              {b.items.map((item) => (
                <li key={item.id} className={`log-item ${item.result ?? ''}`}>
                  <span className={`log-result ${item.result ?? ''}`}>{item.result === 'sent' ? 'Done' : 'Fail'}</span>
                </li>
              ))}
            </ol>
          </section>
        ) : (
        <section key={b.id} className="card">
          <h2 className="card-title">{b.name}</h2>
          <ol className="log-list">
            {b.items.map((item) => (
              <li key={item.id} className={`log-item ${item.result ?? ''}`}>
                <span className="log-grade">{item.grade ?? '–'}</span>
                <span className={`log-result ${item.result ?? ''}`}>
                  {item.result === 'flash' ? 'Flash' : item.result === 'sent' ? 'Sent' : 'Fell'}
                </span>
              </li>
            ))}
          </ol>
        </section>
        ),
      )}
      {session.notes && (
        <section className="card">
          <h2 className="card-title">Notes</h2>
          <p className="notes">{session.notes}</p>
        </section>
      )}
      <button className="btn btn-block btn-ghost-danger" onClick={() => setConfirming(true)}>
        Delete session
      </button>
      {confirming && (
        <ConfirmSheet
          request={{
            title: 'Delete this session?',
            confirmLabel: 'Delete',
            danger: true,
            onConfirm: () => {
              actions.deleteSession(session.id);
              navigate('history');
            },
          }}
          onClose={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
