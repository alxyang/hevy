import type { PyramidRow } from '../lib/session';

/** Sends per grade, hardest on top, with flashes highlighted. */
export function Pyramid({ rows }: { rows: PyramidRow[] }) {
  if (rows.length === 0) return <p className="muted small">No graded sends yet.</p>;
  const max = Math.max(...rows.map((r) => r.sends));
  return (
    <div className="pyramid">
      {rows.map((r) => (
        <div key={r.grade} className="pyramid-row">
          <span className="pyramid-grade">{r.grade}</span>
          <div className="pyramid-track">
            <div className="pyramid-bar" style={{ width: `${(r.sends / max) * 100}%` }}>
              {r.flashes > 0 && <div className="pyramid-flash" style={{ width: `${(r.flashes / r.sends) * 100}%` }} />}
            </div>
          </div>
          <span className="pyramid-count">{r.sends}</span>
        </div>
      ))}
      <div className="pyramid-legend small muted">
        <span className="legend-swatch send" /> Send <span className="legend-swatch flash" /> Flash
      </div>
    </div>
  );
}
