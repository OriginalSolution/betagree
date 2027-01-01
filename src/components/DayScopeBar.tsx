import { DAY_SCOPES, dayScopeLabel, type DayScope } from '../lib/dayScope';

export default function DayScopeBar({
  scope,
  counts,
  onScope,
  compact = false,
}: {
  scope: DayScope;
  counts: Record<DayScope, number>;
  onScope: (scope: DayScope) => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? 'day-scope compact' : 'day-scope'} role="tablist" aria-label="Booking date scope">
      <span className="day-scope-label">Book</span>
      {DAY_SCOPES.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={scope === id}
          className={scope === id ? 'chip on' : 'chip'}
          onClick={() => onScope(id)}
        >
          {dayScopeLabel(id)} ({counts[id] || 0})
        </button>
      ))}
    </div>
  );
}
