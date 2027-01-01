import { useMemo, useState } from 'react';
import type { BookedFeed, MatchCard } from '../types';
import {
  buildConsensusTiers,
  combinedFeedId,
  tierFeedId,
  type ConsensusTierGroup,
  type ConsensusTierPick,
} from '../../scripts/lib/consensus-tiers';
import { bookSportyBetChunks, bookingFailureMessage, resolveScopedBookedFeed, sportyShareUrl } from '../lib/booking';
import { dayScopeLabel, type DayScope } from '../lib/dayScope';
import { telegramShareUrl, whatsappShareUrl } from '../slip';
import { tierPickToLeg, tierShareText } from '../lib/tierLegs';

export default function ConsensusTiers({
  matches,
  bookedFeeds,
  dayScope,
  onCopy,
}: {
  matches: MatchCard[];
  bookedFeeds?: Record<string, BookedFeed>;
  dayScope: DayScope;
  onCopy: (text: string, ok: string) => void;
}) {
  const built = useMemo(() => buildConsensusTiers(matches, { dayScope }), [matches, dayScope]);
  const suffix = dayScope === 'tomorrow' ? '-tomorrow' : dayScope === 'today' ? '' : null;
  const title = `Consensus tiers — ${dayScopeLabel(dayScope)}`;

  return (
    <section className="consensus-tiers" aria-label={title}>
      <div className="sec-h">
        <h2>Consensus tiers — <em>{dayScopeLabel(dayScope)}</em></h2>
        <span>One pick per match · {built.minSources}+ sites · booked by agreement</span>
      </div>
      {!built.tiers.length && <div className="empty">No {dayScopeLabel(dayScope)} consensus-tier picks with {built.minSources}+ sites yet.</div>}
      {built.tiers.map((tier) => (
        <TierCard
          key={String(tier.id)}
          tier={tier}
          feeds={suffix == null ? [] : chunkFeeds(bookedFeeds, (index) => tierFeedId(Number(tier.id), index, suffix), dayScope)}
          onCopy={onCopy}
        />
      ))}
      {built.combined.pickCount > 0 && (
        <TierCard
          tier={built.combined}
          combined
          feeds={suffix == null ? [] : chunkFeeds(bookedFeeds, (index) => combinedFeedId(index, suffix), dayScope)}
          onCopy={onCopy}
        />
      )}
    </section>
  );
}

function chunkFeeds(
  bookedFeeds: Record<string, BookedFeed> | undefined,
  idFor: (index: number) => string,
  dayScope: DayScope,
) {
  const feeds: BookedFeed[] = [];
  for (let index = 0; index < 8; index += 1) {
    const id = idFor(index);
    const feed = bookedFeeds?.[id] || (dayScope === 'today' || dayScope === 'tomorrow' ? resolveScopedBookedFeed(bookedFeeds, id, dayScope) : null);
    if (!feed) break;
    feeds.push(feed);
  }
  return feeds;
}

function TierCard({
  tier,
  feeds,
  combined = false,
  onCopy,
}: {
  tier: ConsensusTierGroup;
  feeds: BookedFeed[];
  combined?: boolean;
  onCopy: (text: string, ok: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [booking, setBooking] = useState(false);
  const [liveCodes, setLiveCodes] = useState<Array<{ code: string; loadUrl: string }>>([]);
  const [error, setError] = useState('');
  const codes = [
    ...liveCodes,
    ...feeds.filter((feed) => feed.code).map((feed) => ({ code: feed.code as string, loadUrl: feed.loadUrl || sportyShareUrl(feed.code as string) })),
  ].filter((row, index, rows) => rows.findIndex((item) => item.code === row.code) === index);
  const share = tierShareText(combined ? 'Combined consensus slip' : `Consensus ${tier.label}`, tier.legs, codes.map((row) => row.code));

  async function rebook() {
    setBooking(true);
    setError('');
    try {
      const booked = await bookSportyBetChunks(tier.legs.map(tierPickToLeg));
      setLiveCodes(booked);
    } catch (err) {
      setError(bookingFailureMessage(err));
    } finally {
      setBooking(false);
    }
  }

  return (
    <article className={combined ? 'tier-card combined' : 'tier-card'}>
      <div className="tier-top">
        <div>
          <b>{combined ? 'Combined slip' : `${tier.label} agreed`}</b>
          <span>{tier.pickCount} {tier.pickCount === 1 ? 'pick' : 'picks'}{tier.totalOdds != null ? ` · total odds ${tier.totalOdds.toFixed(2)}` : ''}</span>
        </div>
        <button className="chip" type="button" onClick={() => setOpen((value) => !value)}>
          {open ? 'Hide legs' : 'Show legs'}
        </button>
      </div>
      {codes.map((row) => (
        <div className="tier-code" key={row.code}>
          <strong>{row.code}</strong>
          <div className="book-actions">
            <button className="chip on" type="button" onClick={() => onCopy(row.code, 'Booking code copied')}>Copy Code</button>
            <a className="chip on" href={row.loadUrl} target="_blank" rel="noreferrer">Open in SportyBet GH</a>
          </div>
        </div>
      ))}
      {!codes.length && <p className="baseline">No pre-booked code yet. Book this {combined ? 'combined slip' : 'tier'} live.</p>}
      <div className="book-actions">
        <button className="chip on" type="button" onClick={rebook} disabled={booking || !tier.legs.length}>
          {booking ? 'Booking…' : codes.length ? 'Rebook live' : 'Book live'}
        </button>
        <button className="chip" type="button" onClick={() => onCopy(share, 'Share card copied')}>Copy share card</button>
        <a className="chip" href={whatsappShareUrl(share)} target="_blank" rel="noopener">WhatsApp</a>
        <a className="chip" href={telegramShareUrl(share)} target="_blank" rel="noopener">Telegram</a>
      </div>
      {error && <p className="baseline">{error}</p>}
      {open && (
        <ol className="tier-legs">
          {tier.legs.map((leg) => <TierLeg key={`${leg.matchId}-${leg.market}-${leg.pick}`} leg={leg} />)}
        </ol>
      )}
    </article>
  );
}

function TierLeg({ leg }: { leg: ConsensusTierPick }) {
  return (
    <li>
      <b>{leg.home} vs {leg.away}</b>
      <span>{leg.label} @ {Number(leg.odds).toFixed(2)} · {leg.agreeing}/{leg.sources} sites</span>
    </li>
  );
}
