import { useMemo, useState } from 'react';
import type { ConsensusFeed, MarketConsensus, MatchCard, StreakCard, StreakDateBucket, StreakEligibility } from '../types';
import { kickoffLabel } from '../lib/format';
import { matchToLeg, streakMarketView } from '../lib/targets';
import type { SlipLeg } from '../slip';
import BookingBar from '../components/BookingBar';
import ConsensusMeta from '../components/ConsensusMeta';
import DnaBreakdown from '../components/DnaBreakdown';
import { sitesAgreeLabel } from '../lib/consensusDisplay';
import { allowsDisplayedPick, capMarketView } from '../../scripts/lib/standing-rules';

type DateFilter = 'today' | 'longWeek' | 'all';
type EligibilityFilter = 'eligible' | 'confirmed' | 'excluded';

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
  const [dateFilter, setDateFilter] = useState<DateFilter>('today');
  const [eligibilityFilter, setEligibilityFilter] = useState<EligibilityFilter>('eligible');
  const board = useMemo(() => streakRows(feed, matches), [feed, matches]);
  const byId = useMemo(() => Object.fromEntries(matches.map((match) => [match.id, match])), [matches]);

  const dated = useMemo(() => board.filter((row) => inDateFilter(row, dateFilter)), [board, dateFilter]);
  const counts = useMemo(() => ({
    today: board.filter((row) => row.dateBucket === 'today').length,
    longWeek: board.filter((row) => row.dateBucket === 'today' || row.dateBucket === 'longWeek').length,
    all: board.length,
    eligible: dated.filter((row) => row.eligibility !== 'excluded').length,
    confirmed: dated.filter((row) => row.eligibility === 'eligible').length,
    excluded: dated.filter((row) => row.eligibility === 'excluded').length,
  }), [board, dated]);

  const visible = useMemo(() => {
    return board
      .filter((row) => inDateFilter(row, dateFilter))
      .filter((row) => inEligibilityFilter(row, eligibilityFilter))
      .sort((a, b) => (b.streakScore || 0) - (a.streakScore || 0) || a.kickoff.localeCompare(b.kickoff));
  }, [board, dateFilter, eligibilityFilter]);

  const booked = bookedForDate(feed, dateFilter);

  return (
    <section className="page">
      <div className="sec-h">
        <h2>BetExplorer <em>Streaks</em></h2>
        <span>Form, squad news, and FTS DNA decide which streaks stay eligible</span>
      </div>
      <div className="chips streak-filters" aria-label="Streak date filters">
        <button type="button" className={dateFilter === 'today' ? 'chip on' : 'chip'} onClick={() => setDateFilter('today')}>Today ({counts.today})</button>
        <button type="button" className={dateFilter === 'longWeek' ? 'chip on' : 'chip'} onClick={() => setDateFilter('longWeek')}>Long Week ({counts.longWeek})</button>
        <button type="button" className={dateFilter === 'all' ? 'chip on' : 'chip'} onClick={() => setDateFilter('all')}>All Dates ({counts.all})</button>
      </div>
      <div className="chips streak-filters" aria-label="Streak eligibility filters">
        <button type="button" className={eligibilityFilter === 'eligible' ? 'chip on' : 'chip'} onClick={() => setEligibilityFilter('eligible')}>Eligible ({counts.eligible})</button>
        <button type="button" className={eligibilityFilter === 'confirmed' ? 'chip on' : 'chip'} onClick={() => setEligibilityFilter('confirmed')}>Confirmed Only ({counts.confirmed})</button>
        <button type="button" className={eligibilityFilter === 'excluded' ? 'chip on' : 'chip'} onClick={() => setEligibilityFilter('excluded')}>Show Excluded ({counts.excluded})</button>
      </div>
      <BookingBar feed={booked} onCopy={onCopy} />
      {!booked?.code && <div className="empty">No live SportyBet GH streak code for this date window yet.</div>}
      {!visible.length && <div className="empty">No BetExplorer streaks fit these date and Form/News/FTS filters.</div>}
      <section className="feed">
        {visible.map((row) => {
          const match = byId[row.id];
          const rawFocus = match ? streakMarketView(match) : (row.top as MarketConsensus | null);
          const focus = match ? capMarketView(match, rawFocus) : rawFocus;
          const dateLabel = row.dateLabel || kickoffLabel(row.kickoff);
          return (
            <article className={`m streak-card ${row.eligibility}`} key={row.id}>
              <div className="mh"><span>{row.league}</span><span>{dateLabel}</span></div>
              <div className="mt">{row.home} <em>vs</em> {row.away}</div>
              <div className="badges">
                <span className={`badge streak-elig ${row.eligibility}`}>{eligibilityLabel(row.eligibility)}</span>
                {(row.streaks || []).map((streak) => <span className="badge streak" key={`${streak.team}-${streak.type}-${streak.count}`}>{streak.label}</span>)}
              </div>
              {!!row.dnaReasons?.length && <p className="signal">{row.dnaReasons.join(' · ')}</p>}
              {row.formSummary && <p className="form-dna">{row.formSummary}</p>}
              {row.ftsSummary && <p className="signal">{row.ftsSummary}</p>}
              {row.newsSummary && <p className="signal">{row.newsSummary}</p>}
              {match && <ConsensusMeta match={match} market={focus} />}
              {match && <DnaBreakdown match={match} market={focus} />}
              <div className="mr">
                <span className="mp">{focus?.label || row.streakPick?.label || 'No pick'}{focus?.sportyOdds ? ` @ ${focus.sportyOdds.toFixed(2)}` : ''}</span>
                <span className="ag">{sitesAgreeLabel(focus?.agreeing, focus?.sources)}</span>
              </div>
              <div className="card-actions">
                <button
                  className="chip on"
                  type="button"
                  disabled={!match || !focus?.pick || row.eligibility === 'excluded' || !allowsDisplayedPick(focus)}
                  onClick={() => {
                    if (!match || !focus) return;
                    const leg = matchToLeg(match, focus);
                    if (leg) onAdd(leg);
                  }}
                >
                  + Slip
                </button>
              </div>
            </article>
          );
        })}
      </section>
    </section>
  );
}

function streakRows(feed: ConsensusFeed, matches: MatchCard[]): StreakCard[] {
  if (feed.streakBoard?.length) return feed.streakBoard;
  return matches
    .filter((match) => (match.streaks || []).length)
    .map((match) => fallbackCard(match));
}

function fallbackCard(match: MatchCard): StreakCard {
  const dna = match.streakDna;
  const verdict = match.squadVerdict?.verdict;
  const eligibility: StreakEligibility = dna?.eligibility
    || (verdict === 'downgrade' || match.excludeFromSlips ? 'excluded' : verdict === 'flag' ? 'flagged' : 'eligible');
  return {
    id: match.id,
    home: match.home,
    away: match.away,
    league: match.league,
    kickoff: match.kickoff,
    dateKey: dna?.dateKey || match.dateKey || null,
    kickoffIso: dna?.kickoffIso || match.kickoffIso || match.kickoff,
    dateLabel: dna?.dateLabel || match.dateLabel || kickoffLabel(match.kickoff),
    dateBucket: (dna?.dateBucket || match.dateBucket || clientDateBucket(match.kickoff)) as StreakDateBucket,
    streaks: match.streaks || [],
    streakScore: match.streakScore || 0,
    streakPick: match.streakPick || null,
    eligibility,
    dnaReasons: dna?.dnaReasons || match.squadVerdict?.reasons || [],
    formSummary: dna?.formSummary || match.squadVerdict?.formLine || null,
    ftsSummary: dna?.ftsSummary || null,
    newsSummary: dna?.newsSummary || match.squadVerdict?.detail || null,
    formDna: match.formDna,
    teamNews: match.teamNews,
    squadVerdict: match.squadVerdict,
    top: streakMarketView(match),
  };
}

function inDateFilter(row: StreakCard, filter: DateFilter) {
  if (filter === 'today') return row.dateBucket === 'today';
  if (filter === 'longWeek') return row.dateBucket === 'today' || row.dateBucket === 'longWeek';
  return true;
}

function inEligibilityFilter(row: StreakCard, filter: EligibilityFilter) {
  if (filter === 'confirmed') return row.eligibility === 'eligible';
  if (filter === 'excluded') return row.eligibility === 'excluded';
  return row.eligibility !== 'excluded';
}

function clientDateBucket(kickoff: string): StreakDateBucket {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Accra' });
  const day = new Date(kickoff).toLocaleDateString('en-CA', { timeZone: 'Africa/Accra' });
  if (day === today) return 'today';
  const diff = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (diff >= 1 && diff < 14) return 'longWeek';
  if (diff < 0) return 'past';
  return 'later';
}

function bookedForDate(feed: ConsensusFeed, filter: DateFilter) {
  if (filter === 'today') return feed.bookedFeeds?.['streaks-today'] || feed.bookedFeeds?.streaks;
  if (filter === 'longWeek') return feed.bookedFeeds?.['streaks-long-week'] || feed.bookedFeeds?.streaks;
  return feed.bookedFeeds?.streaks;
}

function eligibilityLabel(value: StreakEligibility) {
  if (value === 'flagged') return 'Flagged';
  if (value === 'excluded') return 'Excluded';
  return 'Eligible';
}
