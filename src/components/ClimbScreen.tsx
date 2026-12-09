import { useEffect, useRef, useState } from 'react';
import * as actions from '../lib/actions';
import { dismissRinging } from '../lib/engine';
import { isIOS, isStandalone, navigate, useNow } from '../lib/hooks';
import {
  blockTitle,
  campusLabel,
  failedRung,
  formatLadder,
  isCampus,
  isHang,
  nextPending,
  routineSummary,
  rungButtons,
  rungsHit,
  sessionStats,
  sideName,
} from '../lib/session';
import { useApp } from '../lib/store';
import { formatDate, formatElapsed, formatRest } from '../lib/time';
import type { ChecklistItem, Session, SessionBlock, SessionItem } from '../lib/types';
import { GradePicker, RestPicker } from './Pickers';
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
      {formatDate(session.startedAt)} · {stats.boulders} boulders · {stats.sends} sends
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
      message: unlogged > 0 ? `${unlogged} unlogged ${unlogged === 1 ? 'entry' : 'entries'} will be left out.` : undefined,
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

      <WarmupCard items={session.warmup} />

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
          <h2 className="block-name">{blockTitle(block)}</h2>
          <span className="muted small">
            {logged}/{block.items.length} logged
          </span>
        </div>
        <button className="chip" onClick={() => setEditingRest(true)} aria-label="Change rest time">
          ⏱ {formatRest(block.restSec)}
        </button>
      </div>
      {isCampus(block) ? (
        <>
          <p className="campus-help muted small">
            Tap every rung you hit. Outlined rungs are the target ladder. Rest starts after both sides.
          </p>
          {block.items.map((item, i) => (
            <CampusRow key={item.id} blockId={block.id} item={item} set={Math.floor(i / 2) + 1} isNext={item.id === nextItemId} />
          ))}
        </>
      ) : isHang(block) ? (
        <>
          <div className="item-row item-head muted small">
            <span>#</span>
            <span>Edge</span>
            <span>Result</span>
          </div>
          {block.items.map((item, i) => (
            <HangRow key={item.id} block={block} item={item} index={i} isNext={item.id === nextItemId} />
          ))}
        </>
      ) : (
        <>
          <div className="item-row item-head muted small">
            <span>#</span>
            <span>Grade</span>
            <span>Result · tap Sent twice for a flash</span>
          </div>
          {block.items.map((item, i) => (
            <ItemRow key={item.id} blockId={block.id} item={item} index={i} isNext={item.id === nextItemId} />
          ))}
        </>
      )}
      {!isCampus(block) && <div className="block-foot">
        <button className="link" onClick={() => actions.addItem(block.id)}>
          {isHang(block) ? '+ Add set' : '+ Add boulder'}
        </button>
        {last && last.result === null && block.items.length > 0 && (
          <button className="link muted" onClick={() => actions.removeLastPending(block.id)}>
            Remove last
          </button>
        )}
      </div>}
      {editingRest && (
        <RestPicker
          title={`${blockTitle(block)} rest`}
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
  const sendOn = item.result === 'sent' || item.result === 'flash';
  return (
    <div className={`item-row ${isNext ? 'next' : ''} ${item.result ?? ''}`} data-item={item.id}>
      <span className="item-num">{index + 1}</span>
      <button className={`grade-chip ${item.grade ? '' : 'empty'}`} onClick={() => setPicking(true)}>
        {item.grade ?? 'Grade'}
      </button>
      <div className="result-buttons">
        <button
          className={`res res-sent ${sendOn ? 'on' : ''} ${item.result === 'flash' ? 'flash' : ''}`}
          aria-pressed={sendOn}
          onClick={() => actions.tapResult(blockId, item.id, 'sent')}
        >
          {item.result === 'flash' ? 'Flash' : 'Sent'}
        </button>
        <button
          className={`res res-fell ${item.result === 'fell' ? 'on' : ''}`}
          aria-pressed={item.result === 'fell'}
          onClick={() => actions.tapResult(blockId, item.id, 'fell')}
        >
          Fell
        </button>
      </div>
      {picking && (
        <GradePicker
          value={item.grade}
          system={system}
          onPick={(grade) => actions.setGrade(blockId, item.id, grade)}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}

/** A hangboard set: Done or Fail, no grade and no flash. */
function HangRow({ block, item, index, isNext }: { block: SessionBlock; item: SessionItem; index: number; isNext: boolean }) {
  return (
    <div className={`item-row hang-row ${isNext ? 'next' : ''} ${item.result ?? ''}`} data-item={item.id}>
      <span className="item-num">{index + 1}</span>
      <span className="hang-edge">{block.edgeMm ? `${block.edgeMm} mm` : 'Set'}</span>
      <div className="result-buttons">
        <button
          className={`res res-sent ${item.result === 'sent' ? 'on' : ''}`}
          aria-pressed={item.result === 'sent'}
          onClick={() => actions.tapResult(block.id, item.id, 'sent')}
        >
          Done
        </button>
        <button
          className={`res res-fell ${item.result === 'fell' ? 'on' : ''}`}
          aria-pressed={item.result === 'fell'}
          onClick={() => actions.tapResult(block.id, item.id, 'fell')}
        >
          Fail
        </button>
      </div>
    </div>
  );
}

function WarmupCard({ items }: { items: ChecklistItem[] }) {
  const done = items.filter((i) => i.done).length;
  const allDone = items.length > 0 && done === items.length;
  const [open, setOpen] = useState(!allDone);
  // Fold away once everything is ticked.
  useEffect(() => {
    if (allDone) setOpen(false);
  }, [allDone]);
  if (items.length === 0) return null;
  return (
    <section className={`card warmup ${allDone ? 'complete' : ''}`}>
      <button className="warmup-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <h2 className="block-name">Warm-up checklist</h2>
        <span className="warmup-count">{allDone ? '✓ Done' : `${done}/${items.length}`}</span>
        <span className="muted" aria-hidden>
          {open ? '▾' : '▸'}
        </span>
      </button>
      {open && (
        <ul className="checklist">
          {items.map((item) => (
            <li key={item.id}>
              <label className={`check-row ${item.done ? 'done' : ''}`}>
                <input type="checkbox" checked={item.done} onChange={() => actions.toggleWarmup(item.id)} />
                <span>{item.text}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CampusRow({ blockId, item, set, isNext }: { blockId: string; item: SessionItem; set: number; isNext: boolean }) {
  const ladder = item.ladder ?? [];
  const hits = rungsHit(item);
  const missed = failedRung(item);
  const label = campusLabel(item);
  const side = sideName(item.side);
  return (
    <div className={`item-row campus-row ${isNext ? 'next' : ''} ${item.result ?? ''}`} data-item={item.id}>
      <div className="campus-row-head">
        <span className="item-num">
          {set}
          {item.side}
        </span>
        <span className="campus-ladder">
          {formatLadder(ladder)} <span className="muted">{side}</span>
        </span>
        {label && <span className={`campus-hit ${item.result ?? ''}`}>{label}</span>}
      </div>
      <div className="rungs" role="group" aria-label={`Rungs hit, ${formatLadder(ladder)} ${side}`}>
        {rungButtons(item).map((rung) => (
          <button
            key={rung}
            className={`rung ${hits.includes(rung) ? 'hit' : ''} ${ladder.includes(rung) ? 'target' : ''} ${rung === missed ? 'missed' : ''}`}
            aria-pressed={hits.includes(rung)}
            aria-label={`Rung ${rung}`}
            onClick={() => actions.toggleCampusRung(blockId, item.id, rung)}
          >
            {rung}
          </button>
        ))}
      </div>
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
