import type { ConsensusFeed, MatchCard } from '../types';
import { kickoffLabel } from '../lib/format';
import { matchToLeg, streakMarketView } from '../lib/targets';
import type { SlipLeg } from '../slip';
import BookingBar from '../components/BookingBar';

export default function StreaksView({
  feed,
  matches,
  onAdd,
  onCopy,
}: {
  feed: ConsensusFeed;
  matches: MatchCard[];
  onAdd: (leg: SlipLeg) => void;
  onCopy: (text: string, ok: string) => void;
}) {
  const rows = matches
    .filter((match) => (match.streaks || []).length)
    .sort((a, b) => (b.streakScore || 0) - (a.streakScore || 0) || a.kickoff.localeCompare(b.kickoff));
  return (
    <section className="page">
      <div className="sec-h">
        <h2>BetExplorer <em>Streaks</em></h2>
        <span>Winning, unbeaten, and goals streaks matched onto the live board</span>
      </div>
      <BookingBar feed={feed.bookedFeeds?.streaks} onCopy={onCopy} />
      {!rows.length && <div className="empty">No BetExplorer streak matches are on the current board.</div>}
      <section className="feed">
        {rows.map((match) => {
          const focus = streakMarketView(match);
          return (
            <article className="m" key={match.id}>
              <div className="mh"><span>{match.league}</span><span>{kickoffLabel(match.kickoff)}</span></div>
              <div className="mt">{match.home} <em>vs</em> {match.away}</div>
              <div className="badges">{(match.streaks || []).map((row) => <span className="badge streak" key={`${row.team}-${row.type}-${row.count}`}>{row.label}</span>)}</div>
              <div className="mr">
                <span className="mp">{focus?.label || 'No pick'}{focus?.sportyOdds ? ` @ ${focus.sportyOdds.toFixed(2)}` : ''}</span>
                <span className="ag">{focus?.sources ? `${Math.round((focus.agreement || 0) * 100)}%` : '—'}</span>
              </div>
              <div className="card-actions">
                <button className="chip on" type="button" disabled={!focus?.pick} onClick={() => { const leg = focus ? matchToLeg(match, focus) : null; if (leg) onAdd(leg); }}>+ Slip</button>
              </div>
            </article>
          );
        })}
      </section>
    </section>
  );
}
