import { useState } from 'react';
import type { BookVariantId, ConsensusFeed } from '../types';
import { CODE_FEEDS } from '../lib/markets';
import BookingBar from '../components/BookingBar';
import AutomationStatus from '../components/AutomationStatus';
import { sitesAgreeLabel } from '../lib/consensusDisplay';

export default function CodesView({ feed, onCopy }: { feed: ConsensusFeed; onCopy: (text: string, ok: string) => void }) {
  const [feedId, setFeedId] = useState('full');
  const [variant, setVariant] = useState<BookVariantId>('market');
  const selected = CODE_FEEDS.find((row) => row.id === feedId) || CODE_FEEDS[0];
  const booked = feed.bookedFeeds?.[feedId];
  return (
    <section className="page">
      <div className="sec-h">
        <h2>50-Leg <em>Codes</em></h2>
        <span>SportyBet GH booking codes, up to 50 unique-match legs</span>
      </div>
      <AutomationStatus feed={feed} />
      <div className="chips">
        {CODE_FEEDS.map((row) => (
          <button key={row.id} type="button" className={feedId === row.id ? 'chip on' : 'chip'} onClick={() => { setFeedId(row.id); setVariant('market'); }}>{row.label}</button>
        ))}
      </div>
      <BookingBar feed={booked} variant={variant} onVariant={selected.variants ? setVariant : undefined} onCopy={onCopy} />
      {!booked?.code && !booked?.variants && <div className="empty">No live booking code for this feed yet.</div>}
      <div className="code-legs">
        {(booked?.variants?.[variant]?.legs || booked?.legs || []).slice(0, 50).map((leg, index) => (
          <article className="code-leg" key={`${String(leg.eventId || leg.matchId || index)}-${index}`}>
            <b>{String(leg.home || '')} vs {String(leg.away || '')}</b>
            <span>{String(leg.label || leg.selectionLabel || leg.pick || '')} · {leg.odds != null ? Number(leg.odds).toFixed(2) : '—'} · {sitesAgreeLabel(Number(leg.agreeing), Number(leg.sources))}</span>
            {leg.oddsException && typeof leg.oddsException === 'object' && (leg.oddsException as { isException?: boolean }).isException ? <small>&gt;1.42 Exception</small> : null}
          </article>
        ))}
      </div>
    </section>
  );
}
