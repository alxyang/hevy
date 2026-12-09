import { useEffect, useRef, useState } from 'react';
import * as actions from '../lib/actions';
import { navigate } from '../lib/hooks';
import { newId } from '../lib/id';
import { campusBlock, hangBlock } from '../lib/defaults';
import { formatLadder, isBoulder, isCampus, isHang, parseLadder, routineSummary } from '../lib/session';
import { useApp } from '../lib/store';
import { formatRest } from '../lib/time';
import type { Routine, RoutineBlock, WarmupExercise } from '../lib/types';
import { BackIcon } from './Icons';
import { GradePicker, RestPicker, Stepper } from './Pickers';
import { ConfirmSheet, type ConfirmRequest } from './Sheet';

export function RoutinesScreen({ id }: { id: string | null }) {
  if (id === 'warmup') return <WarmupEditor />;
  return id ? <RoutineEditor key={id} id={id} /> : <RoutineList />;
}

function RoutineList() {
  const routines = useApp((s) => s.routines);
  const warmupCount = useApp((s) => s.warmup.length);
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
      <div className="card routine-card">
        <div className="routine-card-text">
          <div className="card-title">Warm-up checklist</div>
          <div className="muted small">
            {warmupCount === 0 ? 'Empty, so it is hidden in sessions' : `${warmupCount} exercises, shown at the start of every session`}
          </div>
        </div>
        <button className="btn" onClick={() => navigate('routines', 'warmup')}>
          Edit
        </button>
      </div>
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
  const addCampus = () => setDraft((d) => ({ ...d, blocks: [...d.blocks, campusBlock()] }));
  const addHang = () => setDraft((d) => ({ ...d, blocks: [...d.blocks, hangBlock(20)] }));
  const setLadders = (blockId: string, ladders: number[][]) => setBlock(blockId, { ladders, count: ladders.length * 2 });

  const save = () => {
    actions.saveRoutine({
      ...draft,
      name: draft.name.trim() || 'Untitled routine',
      blocks: draft.blocks.map((b) => ({
        ...b,
        name: b.name.trim() || (isCampus(b) ? 'Campus' : isHang(b) ? 'Hangboard' : 'Boulders'),
      })),
    });
    navigate('routines');
  };

  const restBlock = draft.blocks.find((b) => b.id === restFor);
  const gradeBlock = draft.blocks.find((b) => b.id === gradeFor);
  const total = (match: (b: RoutineBlock) => boolean) => draft.blocks.filter(match).reduce((n, b) => n + b.count, 0);
  const boulders = total(isBoulder);
  const hangSets = total(isHang);
  const campusAttempts = total(isCampus);
  const extras = [hangSets > 0 && `${hangSets} hangboard sets`, campusAttempts > 0 && `${campusAttempts} campus attempts`].filter(Boolean);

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
        Each block is a group of boulders, hangboard sets or campus ladders. After you log one, the block's rest
        timer starts and alarms when it's time to go again. {boulders} boulders
        {extras.length > 0 ? `, ${extras.join(' and ')}` : ''} in total.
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
          {isCampus(b) ? (
            <>
              <div className="editor-row">
                <span>
                  Ladders <span className="muted small">· each done leading left, then right</span>
                </span>
              </div>
              {(b.ladders ?? []).map((ladder, li) => (
                <LadderInput
                  key={li}
                  value={ladder}
                  onChange={(l) => setLadders(b.id, (b.ladders ?? []).map((x, xi) => (xi === li ? l : x)))}
                  onRemove={() => setLadders(b.id, (b.ladders ?? []).filter((_, xi) => xi !== li))}
                />
              ))}
              <button className="link" onClick={() => setLadders(b.id, [...(b.ladders ?? []), [1, 3, 5]])}>
                + Add ladder
              </button>
              <div className="editor-row">
                <span>
                  Rest after each ladder <span className="muted small">· once both sides are done</span>
                </span>
                <button className="chip" onClick={() => setRestFor(b.id)}>
                  ⏱ {formatRest(b.restSec)}
                </button>
              </div>
            </>
          ) : isHang(b) ? (
            <>
              <div className="editor-row">
                <span>Edge (mm)</span>
                <Stepper value={b.edgeMm ?? 20} min={4} max={50} label="millimetres" onChange={(edgeMm) => setBlock(b.id, { edgeMm })} />
              </div>
              <div className="editor-row">
                <span>Sets</span>
                <Stepper value={b.count} min={1} max={20} label="sets" onChange={(count) => setBlock(b.id, { count })} />
              </div>
              <div className="editor-row">
                <span>Rest between sets</span>
                <button className="chip" onClick={() => setRestFor(b.id)}>
                  ⏱ {formatRest(b.restSec)}
                </button>
              </div>
            </>
          ) : (
            <>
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
            </>
          )}
        </section>
      ))}

      <div className="card-actions">
        <button className="btn" onClick={add}>
          + Boulder block
        </button>
        <button className="btn" onClick={addHang}>
          + Hangboard block
        </button>
        <button className="btn" onClick={addCampus}>
          + Campus block
        </button>
      </div>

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

/**
 * A ladder typed as "1-3-5", "135" or "136.5" (6.5 is a half rung). Only valid
 * ladders are passed up; a bad entry reverts on blur.
 */
function LadderInput({ value, onChange, onRemove }: { value: number[]; onChange: (l: number[]) => void; onRemove: () => void }) {
  const [text, setText] = useState(formatLadder(value));
  const input = useRef<HTMLInputElement>(null);
  // Follow outside changes (e.g. a ladder above was removed) unless the user is typing here.
  useEffect(() => {
    if (document.activeElement !== input.current) setText(formatLadder(value));
  }, [value]);
  return (
    <div className="ladder-input">
      <input
        ref={input}
        value={text}
        inputMode="decimal"
        aria-label="Ladder rungs"
        aria-invalid={parseLadder(text) === null}
        placeholder="1-3-5"
        onChange={(e) => {
          setText(e.target.value);
          const ladder = parseLadder(e.target.value);
          if (ladder) onChange(ladder);
        }}
        onBlur={() => setText(formatLadder(value))}
      />
      <button className="icon-btn danger" aria-label="Remove ladder" onClick={onRemove}>
        ✕
      </button>
    </div>
  );
}

function WarmupEditor() {
  const saved = useApp((s) => s.warmup);
  const [draft, setDraft] = useState<WarmupExercise[]>(() => saved.map((w) => ({ ...w })));

  const set = (id: string, text: string) => setDraft((d) => d.map((w) => (w.id === id ? { ...w, text } : w)));
  const move = (index: number, delta: number) =>
    setDraft((d) => {
      const list = [...d];
      const [w] = list.splice(index, 1);
      list.splice(index + delta, 0, w);
      return list;
    });

  return (
    <div className="page">
      <header className="page-head">
        <button className="icon-btn" aria-label="Back" onClick={() => navigate('routines')}>
          <BackIcon />
        </button>
        <h1>Warm-up checklist</h1>
        <button
          className="btn btn-primary"
          onClick={() => {
            actions.saveWarmup(draft);
            navigate('routines');
          }}
        >
          Save
        </button>
      </header>
      <p className="muted small">Shown at the top of every session to tick off. Changes apply to sessions you start from now on.</p>
      {draft.map((w, i) => (
        <div key={w.id} className="warmup-edit-row">
          <input value={w.text} aria-label={`Exercise ${i + 1}`} placeholder="e.g. Scapular pulls · 10" onChange={(e) => set(w.id, e.target.value)} />
          <button className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
            ↑
          </button>
          <button className="icon-btn" aria-label="Move down" disabled={i === draft.length - 1} onClick={() => move(i, 1)}>
            ↓
          </button>
          <button className="icon-btn danger" aria-label="Remove exercise" onClick={() => setDraft((d) => d.filter((x) => x.id !== w.id))}>
            ✕
          </button>
        </div>
      ))}
      <button className="btn btn-block" onClick={() => setDraft((d) => [...d, { id: newId(), text: '' }])}>
        + Add exercise
      </button>
    </div>
  );
}
