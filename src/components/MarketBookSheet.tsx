import type { BookedFeed, BookVariantId } from '../types';
import BookingBar from './BookingBar';
import { dayScopeLabel, emptyDayScopeMessage, type DayScope } from '../lib/dayScope';

export default function MarketBookSheet({
  open,
  title,
  feed,
  dayScope = 'today',
  eligibleCount = 0,
  variant,
  onVariant,
  onClose,
  onCopy,
}: {
  open: boolean;
  title: string;
  feed?: BookedFeed | null;
  dayScope?: DayScope;
  eligibleCount?: number;
  variant: BookVariantId;
  onVariant: (variant: BookVariantId) => void;
  onClose: () => void;
  onCopy: (text: string, ok: string) => void;
}) {
  if (!open) return null;
  return (
    <div className="sheet" id="market-book-sheet">
      <button className="scrim" type="button" aria-label="Close market booking" onClick={onClose} />
      <section className="panel market-book-panel" aria-label={`Book ${title}`}>
        <div className="panel-top">
          <h2>Book {title}</h2>
          <button className="text-button" type="button" onClick={onClose}>Close</button>
        </div>
        <p className="baseline">SportyBet GH codes for this market, up to 50 unique-match legs. Scope: {dayScopeLabel(dayScope)}{feed?.date ? ` · ${feed.date}` : ''}.</p>
        <BookingBar feed={feed} variant={variant} onVariant={onVariant} onCopy={onCopy} />
        {!feed?.code && !Object.values(feed?.variants || {}).some((row) => row?.code) && (
          <div className="empty">
            {(feed?.legCount || eligibleCount)
              ? `No pre-booked ${dayScopeLabel(dayScope)} code yet. Score picks onto the slip to book this scope.`
              : emptyDayScopeMessage(dayScope, 0)}
          </div>
        )}
      </section>
    </div>
  );
}
