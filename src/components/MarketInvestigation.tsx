import { useState } from 'react';
import type { MarketInvestigation } from '../types';

export function investigationPillLabel(verdict?: string | null) {
  if (verdict === 'trap') return 'Market Trap';
  if (verdict === 'caution') return 'High-Odds Caution';
  if (verdict === 'value') return 'Verified Value';
  return 'High-Odds Intel';
}

export function investigationBadgeClass(verdict?: string | null) {
  if (verdict === 'trap') return 'badge market-trap';
  if (verdict === 'caution') return 'badge market-caution';
  if (verdict === 'value') return 'badge market-value';
  return 'badge';
}

export default function MarketInvestigationPanel({
  investigation,
  compact = false,
  defaultOpen = false,
}: {
  investigation?: MarketInvestigation | null;
  compact?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (!investigation?.triggered) return null;
  return (
    <div className={`why-odds ${investigation.verdict}`}>
      <button
        type="button"
        className={investigationBadgeClass(investigation.verdict)}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        {investigationPillLabel(investigation.verdict)}
      </button>
      {!compact && (
        <button
          type="button"
          className="why-odds-toggle"
          onClick={(event) => {
            event.stopPropagation();
            setOpen((value) => !value);
          }}
        >
          Why high odds?
        </button>
      )}
      {open && (
        <div className="why-odds-drawer">
          <strong>{investigation.headline}</strong>
          <p>{investigation.oddsSummary}</p>
          <ul>
            {(investigation.reasons || []).map((reason) => <li key={reason}>{reason}</li>)}
          </ul>
          {!!investigation.sourcesChecked?.length && (
            <small>Checked: {investigation.sourcesChecked.join(' · ')}</small>
          )}
        </div>
      )}
    </div>
  );
}
