import { useState } from 'react';
import * as actions from '../lib/actions';
import { navigate } from '../lib/hooks';
import { newId } from '../lib/id';
import { routineSummary } from '../lib/session';
import { useApp } from '../lib/store';
import { formatRest } from '../lib/time';
import type { Routine, RoutineBlock } from '../lib/types';
import { BackIcon } from './Icons';
import { GradePicker, RestPicker, Stepper } from './Pickers';
import { ConfirmSheet, type ConfirmRequest } from './Sheet';

export function RoutinesScreen({ id }: { id: string | null }) {
  return id ? <RoutineEditor key={id} id={id} /> : <RoutineList />;
}

function RoutineList() {
  const routines = useApp((s) => s.routines);
  const hasActive = useApp((s) => s.active !== null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  const start = (id: string) => {
    if (!hasActive) actions.startSession(id);
    navigate('climb');
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>Routines</h1>
        <button className="btn btn-primary" onClick={() => navigate('routines', 'new')}>
          + New
        </button>
      </header>
      {routines.map((r) => (
        <div key={r.id} className="card">
          <div className="card-title">{r.name}</div>
          <div className="muted small">{routineSummary(r)}</div>
          <div className="card-actions">
            <button className="btn btn-primary" onClick={() => start(r.id)} disabled={hasActive}>
              Start
            </button>
            <button className="btn" onClick={() => navigate('routines', r.id)}>
              Edit
            </button>
            <button className="btn" onClick={() => actions.duplicateRoutine(r.id)}>
              Duplicate
            </button>
            <button
              className="btn btn-ghost-danger"
              onClick={() =>
                setConfirm({
                  title: `Delete "${r.name}"?`,
                  message: 'Past sessions stay in your history.',
                  confirmLabel: 'Delete',
                  danger: true,
                  onConfirm: () => actions.deleteRoutine(r.id),
                })
              }
            >
              Delete
            </button>
          </div>
        </div>
      ))}
      {hasActive && <p className="muted small">Finish your current session to start another.</p>}
      <button className="btn btn-block" onClick={actions.addTemplateRoutine}>
        + Add the limit bouldering template
      </button>
      {confirm && <ConfirmSheet request={confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}

function blankRoutine(): Routine {
  return {
    id: newId(),
    name: '',
    updatedAt: Date.now(),
    blocks: [{ id: newId(), name: 'Boulders', count: 5, restSec: 120, targetGrade: null }],
  };
}

function RoutineEditor({ id }: { id: string }) {
  const existing = useApp((s) => s.routines.find((r) => r.id === id) ?? null);
  const system = useApp((s) => s.settings.gradeSystem);
  const [draft, setDraft] = useState<Routine>(() => existing ?? blankRoutine());
  const [restFor, setRestFor] = useState<string | null>(null);
  const [gradeFor, setGradeFor] = useState<string | null>(null);

  if (id !== 'new' && !existing) {
    return (
      <div className="page">
        <p className="muted">That routine doesn't exist anymore.</p>
        <button className="btn" onClick={() => navigate('routines')}>
          Back to routines
        </button>
      </div>
    );
  }

  const setBlock = (blockId: string, patch: Partial<RoutineBlock>) =>
    setDraft((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)) }));
  const move = (index: number, delta: number) =>
    setDraft((d) => {
      const blocks = [...d.blocks];
      const [b] = blocks.splice(index, 1);
      blocks.splice(index + delta, 0, b);
      return { ...d, blocks };
    });
  const remove = (blockId: string) => setDraft((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== blockId) }));
  const add = () =>
    setDraft((d) => ({
      ...d,
      blocks: [...d.blocks, { id: newId(), name: `Block ${d.blocks.length + 1}`, count: 5, restSec: 120, targetGrade: null }],
    }));

  const save = () => {
    actions.saveRoutine({
      ...draft,
      name: draft.name.trim() || 'Untitled routine',
      blocks: draft.blocks.map((b) => ({ ...b, name: b.name.trim() || 'Boulders' })),
    });
    navigate('routines');
  };

  const restBlock = draft.blocks.find((b) => b.id === restFor);
  const gradeBlock = draft.blocks.find((b) => b.id === gradeFor);
  const total = draft.blocks.reduce((n, b) => n + b.count, 0);

  return (
    <div className="page">
      <header className="page-head">
        <button className="icon-btn" aria-label="Back" onClick={() => navigate('routines')}>
          <BackIcon />
        </button>
        <h1>{existing ? 'Edit routine' : 'New routine'}</h1>
        <button className="btn btn-primary" onClick={save} disabled={draft.blocks.length === 0}>
          Save
        </button>
      </header>

      <label className="field">
        <span className="field-label">Name</span>
        <input value={draft.name} placeholder="e.g. Limit bouldering" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      </label>

      <p className="muted small">
        Each block is a group of boulders. After you log a boulder, the block's rest timer starts and alarms when it's
        time to climb again. {total} boulders in total.
      </p>

      {draft.blocks.map((b, i) => (
        <section key={b.id} className="card editor-block">
          <div className="editor-block-head">
            <input className="block-name-input" value={b.name} aria-label="Block name" onChange={(e) => setBlock(b.id, { name: e.target.value })} />
            <div className="editor-block-tools">
              <button className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button className="icon-btn" aria-label="Move down" disabled={i === draft.blocks.length - 1} onClick={() => move(i, 1)}>
                ↓
              </button>
              <button className="icon-btn danger" aria-label="Remove block" onClick={() => remove(b.id)}>
                ✕
              </button>
            </div>
          </div>
          <div className="editor-row">
            <span>Boulders</span>
            <Stepper value={b.count} min={1} max={50} label="boulders" onChange={(count) => setBlock(b.id, { count })} />
          </div>
          <div className="editor-row">
            <span>Rest after each</span>
            <button className="chip" onClick={() => setRestFor(b.id)}>
              ⏱ {formatRest(b.restSec)}
            </button>
          </div>
          <div className="editor-row">
            <span>Target grade</span>
            <button className="chip" onClick={() => setGradeFor(b.id)}>
              {b.targetGrade ?? 'None'}
            </button>
          </div>
        </section>
      ))}

      <button className="btn btn-block" onClick={add}>
        + Add block
      </button>

      {restBlock && (
        <RestPicker
          title={`${restBlock.name} rest`}
          value={restBlock.restSec}
          onChange={(restSec) => setBlock(restBlock.id, { restSec })}
          onClose={() => setRestFor(null)}
        />
      )}
      {gradeBlock && (
        <GradePicker
          value={gradeBlock.targetGrade}
          system={system}
          onPick={(targetGrade) => setBlock(gradeBlock.id, { targetGrade })}
          onClose={() => setGradeFor(null)}
        />
      )}
    </div>
  );
}
