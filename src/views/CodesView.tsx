import { useState } from 'react';
import type { BookVariantId, ConsensusFeed } from '../types';
import { CODE_FEEDS } from '../lib/markets';
import BookingBar from '../components/BookingBar';
import AutomationStatus from '../components/AutomationStatus';
import { sitesAgreeLabel } from '../lib/consensusDisplay';
import { resolveScopedBookedFeed } from '../lib/booking';
import { dayScopeLabel, emptyDayScopeMessage, filterByDayScope, groupRowsByAccraDay, type DayScope } from '../lib/dayScope';

export default function CodesView({
  feed,
  dayScope,
  onCopy,
}: {
  feed: ConsensusFeed;
  dayScope: DayScope;
  onCopy: (text: string, ok: string) => void;
}) {
  const [feedId, setFeedId] = useState('full');
  const [variant, setVariant] = useState<BookVariantId>('market');
  const selected = CODE_FEEDS.find((row) => row.id === feedId) || CODE_FEEDS[0];
  const booked = resolveScopedBookedFeed(feed.bookedFeeds, feedId, dayScope)
    || (dayScope === 'today' ? feed.bookedFeeds?.[feedId] : null)
    || (feedId === 'full' ? resolveScopedBookedFeed(feed.bookedFeeds, 'full', dayScope) : null);
  const legs = (booked?.variants?.[variant]?.legs || booked?.legs || []).slice(0, 50);
  const scopedCount = filterByDayScope(feed.matches || [], dayScope).length;
  const dayGroups = groupRowsByAccraDay(legs.map((leg) => ({ ...leg, kickoff: String(leg.kickoff || '') }))) as Array<{
    dateKey: string;
    label: string;
    rows: Array<Record<string, unknown> & { kickoff: string }>;
  }>;
  return (
    <section className="page">
      <div className="sec-h">
        <h2>50-Leg <em>Codes</em></h2>
        <span>{dayScopeLabel(dayScope)} SportyBet GH booking codes, up to 50 unique-match legs</span>
      </div>
      <AutomationStatus feed={feed} />
      <div className="chips">
        {CODE_FEEDS.map((row) => (
          <button key={row.id} type="button" className={feedId === row.id ? 'chip on' : 'chip'} onClick={() => { setFeedId(row.id); setVariant('market'); }}>{row.label}</button>
        ))}
      </div>
      <BookingBar feed={booked} variant={variant} onVariant={selected.variants ? setVariant : undefined} onCopy={onCopy} />
      {!booked?.code && !Object.values(booked?.variants || {}).some((row) => row?.code) && (
        <div className="empty">
          {(legs.length || scopedCount)
            ? `No pre-booked ${dayScopeLabel(dayScope)} code yet. These ${dayScopeLabel(dayScope)} legs stay unpadded.`
            : emptyDayScopeMessage(dayScope, 0)}
        </div>
      )}
      {dayGroups.map((group) => (
        <section className="day-group" key={group.dateKey}>
          <div className="day-group-h">
            <h3>{group.label}</h3>
            <span>{group.rows.length} {group.rows.length === 1 ? 'leg' : 'legs'} · Accra</span>
          </div>
          <div className="code-legs">
            {group.rows.map((leg, index) => (
              <article className="code-leg" key={`${String(leg.eventId || leg.matchId || index)}-${index}`}>
                <b>{String(leg.home || '')} vs {String(leg.away || '')}</b>
                <span>{String(leg.label || leg.selectionLabel || leg.pick || '')} · {leg.odds != null ? Number(leg.odds).toFixed(2) : '—'} · {sitesAgreeLabel(Number(leg.agreeing), Number(leg.sources))}{leg.day ? ` · ${String(leg.day)}` : ''}</span>
                {leg.oddsException && typeof leg.oddsException === 'object' && (leg.oddsException as { isException?: boolean }).isException ? <small>&gt;1.42 Exception</small> : null}
              </article>
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
