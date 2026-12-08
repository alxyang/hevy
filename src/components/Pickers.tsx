import { gradesFor } from '../lib/grades';
import { formatRest } from '../lib/time';
import type { GradeSystem } from '../lib/types';
import { Sheet } from './Sheet';

export function GradePicker({
  value,
  system,
  onPick,
  onClose,
}: {
  value: string | null;
  system: GradeSystem;
  onPick: (grade: string | null) => void;
  onClose: () => void;
}) {
  const grades = gradesFor(system);
  // Keep a grade from the other system selectable if that's what is stored.
  const options = value && !grades.includes(value) ? [value, ...grades] : grades;
  const pick = (g: string | null) => {
    onPick(g);
    onClose();
  };
  return (
    <Sheet title="Grade" onClose={onClose}>
      <div className="grade-grid">
        {options.map((g) => (
          <button key={g} className={`grade-option ${g === value ? 'on' : ''}`} onClick={() => pick(g)}>
            {g}
          </button>
        ))}
      </div>
      <button className="btn btn-block" onClick={() => pick(null)}>
        No grade
      </button>
    </Sheet>
  );
}

const REST_PRESETS = [0, 30, 60, 90, 120, 180, 240, 300, 420, 600];

export function RestPicker({
  title = 'Rest between boulders',
  value,
  onChange,
  onClose,
}: {
  title?: string;
  value: number;
  onChange: (sec: number) => void;
  onClose: () => void;
}) {
  const set = (sec: number) => onChange(Math.max(0, Math.min(60 * 60, sec)));
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="rest-picker-value">
        <button className="btn btn-round" aria-label="15 seconds less" onClick={() => set(value - 15)}>
          −15
        </button>
        <span className="rest-picker-time">{formatRest(value)}</span>
        <button className="btn btn-round" aria-label="15 seconds more" onClick={() => set(value + 15)}>
          +15
        </button>
      </div>
      <div className="chip-row">
        {REST_PRESETS.map((sec) => (
          <button key={sec} className={`chip ${sec === value ? 'on' : ''}`} onClick={() => set(sec)}>
            {sec === 0 ? 'None' : formatRest(sec)}
          </button>
        ))}
      </div>
      <button className="btn btn-primary btn-block" onClick={onClose}>
        Done
      </button>
    </Sheet>
  );
}

export function Stepper({
  value,
  min = 1,
  max = 99,
  onChange,
  label,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
  label: string;
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button aria-label={`Fewer ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <span className="stepper-value">{value}</span>
      <button aria-label={`More ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}
