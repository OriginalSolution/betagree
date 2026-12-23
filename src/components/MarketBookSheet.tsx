import type { BookedFeed, BookVariantId } from '../types';
import BookingBar from './BookingBar';

export default function MarketBookSheet({
  open,
  title,
  feed,
  variant,
  onVariant,
  onClose,
  onCopy,
}: {
  open: boolean;
  title: string;
  feed?: BookedFeed | null;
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
        <p className="baseline">SportyBet GH codes for this market, up to 50 unique-match legs.</p>
        <BookingBar feed={feed} variant={variant} onVariant={onVariant} onCopy={onCopy} />
        {!feed?.variants && !feed?.code && <div className="empty">No live booking code for this market yet.</div>}
      </section>
    </div>
  );
}
