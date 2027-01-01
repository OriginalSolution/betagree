import { useMemo, useState } from 'react';
import type { BookedFeed, BookVariantId } from '../types';
import { clock } from '../lib/format';
import { bookSportyBet, bookingFailureMessage, closestBookedCode, resolveBookedFeed, resolveScopedBookedFeed, sportyShareUrl } from '../lib/booking';
import { dayScopeLabel, emptyDayScopeMessage, filterByDayScope, inDayScope, type DayScope } from '../lib/dayScope';
import { slipShareText, slipTotals, sportyLegList, telegramShareUrl, whatsappShareUrl, type SlipLeg } from '../slip';
import { feedback } from '../lib/feedback';
import BookingBar from './BookingBar';
import { sitesAgreeLabel } from '../lib/consensusDisplay';

export default function SlipDrawer({
  open,
  legs,
  bookedFeeds,
  marketFeedId,
  dayScope = 'today',
  onClose,
  onRemove,
  onCopy,
}: {
  open: boolean;
  legs: SlipLeg[];
  bookedFeeds?: Record<string, BookedFeed>;
  marketFeedId: string;
  dayScope?: DayScope;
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
  const scopedLegs = useMemo(() => filterByDayScope(legs, dayScope), [legs, dayScope]);
  const outOfScope = legs.filter((leg) => !inDayScope(leg.kickoff, dayScope));
  const matched = useMemo(() => closestBookedCode(bookedFeeds, scopedLegs), [bookedFeeds, scopedLegs]);
  const fallbackFeed = resolveScopedBookedFeed(bookedFeeds, marketFeedId, dayScope)
    || resolveScopedBookedFeed(bookedFeeds, 'full', dayScope)
    || (dayScope === 'today' ? bookedFeeds?.[marketFeedId] || bookedFeeds?.full : null);
  const fallback = resolveBookedFeed(fallbackFeed, 'market');
  const summary = slipShareText(scopedLegs, liveCode?.code || matched?.feed.code ? `SportyBet code ${liveCode?.code || matched?.feed.code}` : null);

  async function book() {
    setBooking(true);
    setBookError('');
    try {
      if (!scopedLegs.length) throw new Error(emptyDayScopeMessage(dayScope, 0));
      const result = await bookSportyBet(scopedLegs);
      setLiveCode(result);
      feedback('whistle', [18, 40, 18]);
    } catch (error) {
      setLiveCode(null);
      setBookError(bookingFailureMessage(error));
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
        <p className="baseline">Booking scope: {dayScopeLabel(dayScope)}. Custom slips only book {dayScopeLabel(dayScope)} games.</p>
        {!legs.length && <p className="empty-slip">Nothing in here yet. Score a pick and it lands here.</p>}
        {!!outOfScope.length && <p className="baseline">{outOfScope.length} pick{outOfScope.length === 1 ? '' : 's'} sit outside {dayScopeLabel(dayScope)} and will stay off this booking.</p>}
        {!!legs.length && !scopedLegs.length && <div className="empty">{emptyDayScopeMessage(dayScope, 0)}</div>}
        {legs.map((leg) => (
          <div className="leg" key={leg.id}>
            <div>
              <b>{leg.pick}</b>
              <small>{leg.marketLabel} · {leg.home} vs {leg.away}{leg.kickoff ? ', ' + clock(leg.kickoff) + ' GMT' : ''} · {sitesAgreeLabel(leg.agreeing, leg.sources)}</small>
              {leg.oddsException?.isException && <small>&gt;1.42 Exception · {leg.oddsException.headline}</small>}
            </div>
            <strong>{leg.odds.toFixed(2)}</strong>
            <button className="text-button" type="button" aria-label={'Remove ' + leg.pick} onClick={() => onRemove(leg.id)}>Remove</button>
          </div>
        ))}
        <div className="row first"><span>Total odds</span><strong>{money}</strong></div>
        <div className="row"><label htmlFor="stake">Stake (GHS)</label><input id="stake" inputMode="decimal" value={stake} onChange={(event) => setStake(event.target.value.replace(/[^0-9.]/g, ''))} /></div>
        <div className="row"><span>Pays</span><strong>GHS {pays.toFixed(2)}</strong></div>
        <div className="row"><span>Chance they all win</span><strong>{legs.length ? Math.round(totals.chance * 100) + '%' : '0%'}</strong></div>
        {!!scopedLegs.length && (
          <button className="share book custom-book" type="button" onClick={book} disabled={booking}>
            {booking ? 'Booking custom slip…' : `Book ${dayScopeLabel(dayScope)} Slip on SportyBet GH`}
          </button>
        )}
        {liveCode && (
          <div className="book-fallback">
            <p>Live SportyBet code <b>{liveCode.code}</b></p>
            <div className="book-actions">
              <button className="chip on" type="button" onClick={() => { feedback('click', 12); onCopy(liveCode.code, 'Booking code copied'); }}>Copy Code</button>
              <a className="chip on" href={liveCode.loadUrl} target="_blank" rel="noreferrer">Open in SportyBet GH</a>
            </div>
          </div>
        )}
        {!!legs.length && !liveCode && (
          <div className="book-fallback">
            {bookError && <p className="baseline">{bookError}</p>}
            {bookError && <p className="baseline">Closest real pre-booked code and a copyable slip stay available.</p>}
            {matched?.feed.code && (
              <>
                <p>
                  Closest pre-booked code <b>{matched.feed.code}</b>
                  <span className="badge overlap-badge">{matched.hits}/{matched.total} legs overlap</span>
                </p>
                <div className="book-actions">
                  <button className="chip on" type="button" onClick={() => { feedback('click', 12); onCopy(matched.feed.code || '', 'Booking code copied'); }}>Copy Code</button>
                  <a className="chip on" href={matched.feed.loadUrl || sportyShareUrl(matched.feed.code)} target="_blank" rel="noreferrer">Open in SportyBet GH</a>
                </div>
              </>
            )}
            <p>Custom slip summary</p>
            <pre className="leg-list">{summary}</pre>
            <div className="book-actions">
              <button className="chip" type="button" onClick={() => { feedback('click', 12); onCopy(summary, 'Custom slip summary copied'); }}>Copy Custom Slip Summary</button>
              <a className="chip" href={whatsappShareUrl(summary)} target="_blank" rel="noopener">Share to WhatsApp</a>
              <a className="chip" href={telegramShareUrl(summary)} target="_blank" rel="noopener">Share to Telegram</a>
            </div>
            <p>Copyable SportyBet leg list</p>
            <pre className="leg-list">{sportyLegList(scopedLegs)}</pre>
            <button className="chip" type="button" onClick={() => onCopy(sportyLegList(scopedLegs), 'Leg list copied')}>Copy leg list</button>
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
