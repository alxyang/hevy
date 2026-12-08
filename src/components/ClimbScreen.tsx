import { useEffect, useRef, useState } from 'react';
import * as actions from '../lib/actions';
import { dismissRinging } from '../lib/engine';
import { isIOS, isStandalone, navigate, useNow } from '../lib/hooks';
import { isFlash, nextPending, routineSummary, sessionStats } from '../lib/session';
import { useApp } from '../lib/store';
import { formatDate, formatElapsed, formatRest } from '../lib/time';
import type { Session, SessionBlock, SessionItem } from '../lib/types';
import { GradePicker, RestPicker, Stepper } from './Pickers';
import { ConfirmSheet, Sheet, type ConfirmRequest } from './Sheet';

export function ClimbScreen() {
  const active = useApp((s) => s.active);
  return active ? <SessionView session={active} /> : <StartView />;
}

function StartView() {
  const routines = useApp((s) => s.routines);
  const last = useApp((s) => s.history[0] ?? null);
  return (
    <div className="page">
      <header className="page-head">
        <h1>Climb</h1>
      </header>
      <InstallHint />
      <h2 className="section-title">Start a session</h2>
      {routines.map((r) => (
        <div key={r.id} className="card routine-card">
          <div className="routine-card-text">
            <div className="card-title">{r.name}</div>
            <div className="muted small">{routineSummary(r)}</div>
          </div>
          <button className="btn btn-primary" onClick={() => actions.startSession(r.id)}>
            Start
          </button>
        </div>
      ))}
      {routines.length === 0 && (
        <div className="card muted">
          No routines yet.{' '}
          <button className="link" onClick={() => navigate('routines', 'new')}>
            Create one
          </button>
        </div>
      )}
      <button className="btn btn-block" onClick={() => actions.startSession(null)}>
        Start an empty session
      </button>
      {last && (
        <>
          <h2 className="section-title">Last session</h2>
          <button className="card card-button" onClick={() => navigate('history', last.id)}>
            <div className="card-title">{last.name}</div>
            <LastSessionLine session={last} />
          </button>
        </>
      )}
    </div>
  );
}

function LastSessionLine({ session }: { session: Session }) {
  const stats = sessionStats(session);
  return (
    <div className="muted small">
      {formatDate(session.startedAt)} · {stats.logged} boulders · {stats.sends} sends
      {stats.topSend ? ` · top ${stats.topSend}` : ''}
    </div>
  );
}

function InstallHint() {
  const [hidden, setHidden] = useState(() => isStandalone() || localStorage.getItem('crux.hideInstall') === '1');
  if (hidden) return null;
  return (
    <div className="card hint">
      <div className="card-title">Put Crux on your home screen</div>
      <p className="small">
        {isIOS
          ? 'In Safari, tap Share, then "Add to Home Screen". Open it from there: it runs full screen, works offline and keeps your data.'
          : 'Open your browser menu and choose "Install app" or "Add to Home screen".'}
      </p>
      <button
        className="link small"
        onClick={() => {
          localStorage.setItem('crux.hideInstall', '1');
          setHidden(true);
        }}
      >
        Hide
      </button>
    </div>
  );
}

function SessionView({ session }: { session: Session }) {
  const now = useNow(1000);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [addingBlock, setAddingBlock] = useState(false);
  const stats = sessionStats(session, now);
  const next = nextPending(session);
  const nextId = next?.item.id ?? null;

  // After logging a boulder, bring the next one into view (above the rest bar).
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (nextId) document.querySelector(`[data-item="${nextId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [nextId]);

  const finish = () => {
    if (stats.logged === 0) {
      setConfirm({
        title: 'Nothing logged yet',
        message: 'Discard this session?',
        confirmLabel: 'Discard',
        danger: true,
        onConfirm: () => {
          dismissRinging();
          actions.discardSession();
        },
      });
      return;
    }
    const unlogged = stats.planned - stats.logged;
    setConfirm({
      title: 'Finish session?',
      message: unlogged > 0 ? `${unlogged} boulder${unlogged === 1 ? '' : 's'} not logged will be left out.` : undefined,
      confirmLabel: 'Finish',
      onConfirm: () => {
        dismissRinging();
        const saved = actions.finishSession();
        if (saved) navigate('history', saved.id);
      },
    });
  };

  return (
    <div className="page session">
      <header className="session-head">
        <div>
          <h1>{session.name}</h1>
          <div className="muted small tabular">
            {formatElapsed(now - session.startedAt)} · {stats.logged}/{stats.planned} logged · {stats.sends} sent
          </div>
        </div>
        <button className="btn btn-primary" onClick={finish}>
          Finish
        </button>
      </header>

      {session.blocks.map((block) => (
        <BlockCard key={block.id} block={block} nextItemId={nextId} />
      ))}

      <button className="btn btn-block" onClick={() => setAddingBlock(true)}>
        + Add block
      </button>

      <label className="field">
        <span className="field-label">Notes</span>
        <textarea
          rows={3}
          value={session.notes}
          placeholder="How did it feel? Projects to come back to?"
          onChange={(e) => actions.setNotes(e.target.value)}
        />
      </label>

      <button
        className="btn btn-block btn-ghost-danger"
        onClick={() =>
          setConfirm({
            title: 'Discard session?',
            message: 'Everything logged in this session will be lost.',
            confirmLabel: 'Discard',
            danger: true,
            onConfirm: () => {
              dismissRinging();
              actions.discardSession();
            },
          })
        }
      >
        Discard session
      </button>

      {confirm && <ConfirmSheet request={confirm} onClose={() => setConfirm(null)} />}
      {addingBlock && <AddBlockSheet onClose={() => setAddingBlock(false)} />}
    </div>
  );
}

function BlockCard({ block, nextItemId }: { block: SessionBlock; nextItemId: string | null }) {
  const [editingRest, setEditingRest] = useState(false);
  const logged = block.items.filter((i) => i.result !== null).length;
  const last = block.items.at(-1);
  return (
    <section className="card block">
      <div className="block-head">
        <div>
          <h2 className="block-name">{block.name}</h2>
          <span className="muted small">
            {logged}/{block.items.length} logged
          </span>
        </div>
        <button className="chip" onClick={() => setEditingRest(true)} aria-label="Change rest time">
          ⏱ {formatRest(block.restSec)}
        </button>
      </div>
      <div className="item-row item-head muted small">
        <span>#</span>
        <span>Grade</span>
        <span>Tries</span>
        <span>Result</span>
      </div>
      {block.items.map((item, i) => (
        <ItemRow key={item.id} blockId={block.id} item={item} index={i} isNext={item.id === nextItemId} />
      ))}
      <div className="block-foot">
        <button className="link" onClick={() => actions.addItem(block.id)}>
          + Add boulder
        </button>
        {last && last.result === null && block.items.length > 0 && (
          <button className="link muted" onClick={() => actions.removeLastPending(block.id)}>
            Remove last
          </button>
        )}
      </div>
      {editingRest && (
        <RestPicker
          title={`${block.name} rest`}
          value={block.restSec}
          onChange={(sec) => actions.setBlockRest(block.id, sec)}
          onClose={() => setEditingRest(false)}
        />
      )}
    </section>
  );
}

function ItemRow({ blockId, item, index, isNext }: { blockId: string; item: SessionItem; index: number; isNext: boolean }) {
  const system = useApp((s) => s.settings.gradeSystem);
  const [picking, setPicking] = useState(false);
  const toggle = (result: 'sent' | 'fell') => actions.logItem(blockId, item.id, item.result === result ? null : result);
  return (
    <div className={`item-row ${isNext ? 'next' : ''} ${item.result ?? ''}`} data-item={item.id}>
      <span className="item-num">{index + 1}</span>
      <button className={`grade-chip ${item.grade ? '' : 'empty'}`} onClick={() => setPicking(true)}>
        {item.grade ?? 'Grade'}
      </button>
      <Stepper value={item.attempts} label="tries" onChange={(attempts) => actions.updateItem(blockId, item.id, { attempts })} />
      <div className="result-buttons">
        <button className={`res res-sent ${item.result === 'sent' ? 'on' : ''}`} aria-pressed={item.result === 'sent'} onClick={() => toggle('sent')}>
          {item.result === 'sent' && isFlash(item) ? '⚡ Flash' : 'Sent'}
        </button>
        <button className={`res res-fell ${item.result === 'fell' ? 'on' : ''}`} aria-pressed={item.result === 'fell'} onClick={() => toggle('fell')}>
          Fell
        </button>
      </div>
      {picking && (
        <GradePicker
          value={item.grade}
          system={system}
          onPick={(grade) => actions.updateItem(blockId, item.id, { grade })}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}

function AddBlockSheet({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [restSec, setRestSec] = useState(180);
  const [pickingRest, setPickingRest] = useState(false);
  if (pickingRest) {
    return <RestPicker value={restSec} onChange={setRestSec} onClose={() => setPickingRest(false)} />;
  }
  return (
    <Sheet title="Add block" onClose={onClose}>
      <label className="field">
        <span className="field-label">Name</span>
        <input value={name} placeholder="e.g. Projects, Board, Cool-down" onChange={(e) => setName(e.target.value)} />
      </label>
      <button className="btn btn-block" onClick={() => setPickingRest(true)}>
        Rest between boulders: {formatRest(restSec)}
      </button>
      <div className="sheet-actions">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          onClick={() => {
            actions.addBlock(name.trim() || 'Extra', restSec);
            onClose();
          }}
        >
          Add
        </button>
      </div>
    </Sheet>
  );
}
