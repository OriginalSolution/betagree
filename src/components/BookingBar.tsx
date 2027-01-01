import { useState } from 'react';
import type { BookedFeed, BookVariantId } from '../types';
import { BOOK_VARIANT_PILLS } from '../lib/markets';
import { bookedOddsRange, resolveBookedFeed } from '../lib/booking';

export default function BookingBar({
  feed,
  onCopy,
  variant = 'market',
  onVariant,
}: {
  feed?: BookedFeed | null;
  onCopy: (text: string, ok: string) => void;
  variant?: BookVariantId;
  onVariant?: (variant: BookVariantId) => void;
}) {
  const [copied, setCopied] = useState(false);
  const active = resolveBookedFeed(feed, onVariant ? variant : 'market');
  const hasCode = Boolean(active?.code || Object.values(feed?.variants || {}).some((row) => row?.code));
  if (!hasCode) return null;
  const oddsRange = bookedOddsRange(active);
  return (
    <div className="book-bar">
      {onVariant && feed?.variants && (
        <div className="book-variants" role="tablist" aria-label="SportyBet slip grouping">
          {BOOK_VARIANT_PILLS.map((row) => (
            <button
              key={row.id}
              type="button"
              role="tab"
              aria-selected={variant === row.id}
              className={variant === row.id ? 'chip on' : 'chip'}
              onClick={() => onVariant(row.id)}
            >
              {row.label}
            </button>
          ))}
        </div>
      )}
      <div className="book-main">
        <div>
          <span>SportyBet booking code{active?.sortLabel ? ` · ${active.sortLabel}` : ''}{active?.date ? ` · ${active.date}` : ''}{feed?.date && !active?.date ? ` · ${feed.date}` : ''}</span>
          <b>{active?.code || '—'}</b>
          <em>
            {active?.legCount || 0} legs
            {oddsRange ? ` · odds ${oddsRange}` : ''}
            {active?.combinedOdds != null && active.combinedOdds < 1000 ? ` · combined ${active.combinedOdds.toFixed(2)}` : ''}
          </em>
        </div>
        <div className="book-actions">
          <button
            className="chip on"
            type="button"
            disabled={!active?.code}
            onClick={() => {
              if (!active?.code) return;
              onCopy(active.code, 'Booking code copied');
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            }}
          >
            {copied ? 'Copied!' : 'Copy Code'}
          </button>
          {active?.loadUrl && <a className="chip on" href={active.loadUrl} target="_blank" rel="noreferrer">Open in SportyBet GH</a>}
        </div>
      </div>
    </div>
  );
}
