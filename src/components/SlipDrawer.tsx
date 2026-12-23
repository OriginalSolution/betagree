import { useMemo, useState } from 'react';
import type { BookedFeed, BookVariantId } from '../types';
import { clock } from '../lib/format';
import { bookSportyBet, matchBookedCode, resolveBookedFeed } from '../lib/booking';
import { slipShareText, slipTotals, sportyLegList, type SlipLeg } from '../slip';
import BookingBar from './BookingBar';

export default function SlipDrawer({
  open,
  legs,
  bookedFeeds,
  marketFeedId,
  onClose,
  onRemove,
  onCopy,
}: {
  open: boolean;
  legs: SlipLeg[];
  bookedFeeds?: Record<string, BookedFeed>;
  marketFeedId: string;
  onClose: () => void;
  onRemove: (id: string) => void;
  onCopy: (text: string, ok: string) => void;
}) {
  const [stake, setStake] = useState('10');
  const [booking, setBooking] = useState(false);
  const [liveCode, setLiveCode] = useState<{ code: string; loadUrl: string } | null>(null);
  const [bookError, setBookError] = useState('');
  const [variant, setVariant] = useState<BookVariantId>('market');
  const totals = slipTotals(legs);
  const money = legs.length ? totals.total.toFixed(2) : '0.00';
  const pays = (parseFloat(stake) || 0) * (legs.length ? totals.total : 0);
  const matched = useMemo(() => matchBookedCode(bookedFeeds, legs), [bookedFeeds, legs]);
  const fallbackFeed = bookedFeeds?.[marketFeedId] || bookedFeeds?.full;
  const fallback = resolveBookedFeed(fallbackFeed, 'market');
  const share = 'https://wa.me/?text=' + encodeURIComponent(slipShareText(legs, liveCode?.code || matched?.code ? `SportyBet code ${liveCode?.code || matched?.code}` : null));

  async function book() {
    setBooking(true);
    setBookError('');
    try {
      const result = await bookSportyBet(legs);
      setLiveCode(result);
    } catch (error) {
      setLiveCode(null);
      setBookError(error instanceof Error ? error.message : 'SportyBet booking is unavailable from this browser.');
    } finally {
      setBooking(false);
    }
  }

  if (!open) return null;
  return (
    <div className="sheet" id="sheet">
      <button className="scrim" type="button" aria-label="Close slip" onClick={onClose} />
      <section className="panel" aria-label="Slip">
        <div className="panel-top"><h2>Slip</h2><button className="text-button" type="button" onClick={onClose}>Close</button></div>
        {!legs.length && <p className="empty-slip">Nothing in here yet. Score a pick and it lands here.</p>}
        {legs.map((leg) => (
          <div className="leg" key={leg.id}>
            <div>
              <b>{leg.pick}</b>
              <small>{leg.marketLabel} · {leg.home} vs {leg.away}{leg.kickoff ? ', ' + clock(leg.kickoff) + ' GMT' : ''}</small>
            </div>
            <strong>{leg.odds.toFixed(2)}</strong>
            <button className="text-button" type="button" aria-label={'Remove ' + leg.pick} onClick={() => onRemove(leg.id)}>Remove</button>
          </div>
        ))}
        <div className="row first"><span>Total odds</span><strong>{money}</strong></div>
        <div className="row"><label htmlFor="stake">Stake (GHS)</label><input id="stake" inputMode="decimal" value={stake} onChange={(event) => setStake(event.target.value.replace(/[^0-9.]/g, ''))} /></div>
        <div className="row"><span>Pays</span><strong>GHS {pays.toFixed(2)}</strong></div>
        <div className="row"><span>Chance they all win</span><strong>{legs.length ? Math.round(totals.chance * 100) + '%' : '0%'}</strong></div>
        {!!legs.length && <a className="share" href={share} target="_blank" rel="noopener">Share on WhatsApp</a>}
        {!!legs.length && (
          <button className="share book" type="button" onClick={book} disabled={booking}>
            {booking ? 'Booking…' : 'Book on SportyBet GH'}
          </button>
        )}
        {liveCode && (
          <div className="book-fallback">
            <p>Live SportyBet code <b>{liveCode.code}</b></p>
            <div className="book-actions">
              <button className="chip on" type="button" onClick={() => onCopy(liveCode.code, 'Booking code copied')}>Copy Code</button>
              <a className="chip on" href={liveCode.loadUrl} target="_blank" rel="noreferrer">Open in SportyBet GH</a>
            </div>
          </div>
        )}
        {!!legs.length && !liveCode && (
          <div className="book-fallback">
            {bookError && <p className="baseline">{bookError} Use a matching pre-booked code or copy the leg list.</p>}
            {matched?.code && (
              <>
                <p>Matching pre-booked code <b>{matched.code}</b> covers these picks.</p>
                <div className="book-actions">
                  <button className="chip on" type="button" onClick={() => onCopy(matched.code || '', 'Booking code copied')}>Copy Code</button>
                  {matched.loadUrl && <a className="chip on" href={matched.loadUrl} target="_blank" rel="noreferrer">Open in SportyBet GH</a>}
                </div>
              </>
            )}
            <p>Copyable SportyBet leg list</p>
            <pre className="leg-list">{sportyLegList(legs)}</pre>
            <button className="chip" type="button" onClick={() => onCopy(sportyLegList(legs), 'Leg list copied')}>Copy leg list</button>
            {fallback?.code && (
              <p className="baseline">50-leg {fallback.label || 'market'} code stays ready if a custom book cannot finish.</p>
            )}
          </div>
        )}
        {fallbackFeed && <BookingBar feed={fallbackFeed} onCopy={onCopy} variant={variant} onVariant={fallbackFeed.variants ? setVariant : undefined} />}
      </section>
    </div>
  );
}
