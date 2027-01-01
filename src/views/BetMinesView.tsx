import { useMemo, useState } from 'react';
import type { BetminesBoardRow, BetminesBoards, BookedFeed, ConsensusFeed, MarketId, MatchCard } from '../types';
import { kickoffLabel } from '../lib/format';
import { matchToLeg } from '../lib/targets';
import type { SlipLeg } from '../slip';
import BookingBar from '../components/BookingBar';
import { sitesAgreeLabel } from '../lib/consensusDisplay';
import { allowsDisplayedPick } from '../../scripts/lib/standing-rules';

const TABS: { id: string; label: string }[] = [
  { id: 'consensus', label: 'BetMines × Consensus' },
  { id: 'suggested', label: 'Suggested bets' },
  { id: 'trends', label: 'Trends' },
  { id: 'advanced', label: 'Advanced team stats' },
  { id: 'leagues', label: 'Leagues' },
  { id: 'best-leagues', label: 'Best leagues' },
  { id: 'best-odds', label: 'Best odds' },
];

export default function BetMinesView({
  feed,
  matches,
  slipIds,
  onAdd,
  onCopy,
}: {
  feed: ConsensusFeed;
  matches: MatchCard[];
  slipIds: string[];
  onAdd: (leg: SlipLeg) => void;
  onCopy: (text: string, ok: string) => void;
}) {
  const [tab, setTab] = useState('consensus');
  const [scope, setScope] = useState<'today' | 'week'>('today');
  const boards = feed.betminesBoards;
  const board = tab === 'consensus' ? boards?.consensusMarket : boards?.tabs?.[tab];
  const rows = scope === 'today' ? (board?.today || []) : (board?.week || []);
  const byId = useMemo(() => Object.fromEntries(matches.map((match) => [match.id, match])), [matches]);
  const todayFeed = feed.bookedFeeds?.[`betmines-${tab}-today`];
  const weekFeed = feed.bookedFeeds?.[`betmines-${tab}-week`];
  const dayFeeds = dayBookedFeeds(feed, tab, board);

  return (
    <section className="page">
      <div className="sec-h">
        <h2>BetMines <em>Rankings</em></h2>
        <span>Composite score from trends, form, FTS, league baselines, consensus, and track-record weight · 0 SRL · 0 NG · 1.42 cap</span>
      </div>
      <p className="count-line">
        {boards?.premium ? 'Premium session' : 'Public endpoints'}
        {boards?.reachable === false ? ' · BetMines unreachable this run' : ''}
        {' · xG unavailable from BetMines pre-match'}
      </p>
      <div className="chips market-chips">
        {TABS.map((row) => (
          <button key={row.id} type="button" className={tab === row.id ? 'chip on' : 'chip'} onClick={() => setTab(row.id)}>{row.label}</button>
        ))}
      </div>
      <div className="chips">
        <button type="button" className={scope === 'today' ? 'chip on' : 'chip'} onClick={() => setScope('today')}>Today</button>
        <button type="button" className={scope === 'week' ? 'chip on' : 'chip'} onClick={() => setScope('week')}>This week</button>
      </div>
      <BookingBar feed={scope === 'today' ? todayFeed : weekFeed} onCopy={onCopy} />
      {!(scope === 'today' ? todayFeed?.code : weekFeed?.code) && (
        <div className="empty">No live SportyBet code for this BetMines slip yet. The hourly pipeline books Today and This week in codes of at most 10 legs.</div>
      )}
      {scope === 'week' && dayFeeds.map((item) => (
        <div className="book-market-card" key={item.id}>
          <div className="sec-h"><h2>{item.label}</h2><span>Max 10 legs</span></div>
          <BookingBar feed={item.feed} onCopy={onCopy} />
          {!item.feed?.code && <div className="empty">No {item.label} code yet.</div>}
        </div>
      ))}
      {!rows.length && <div className="empty">No ranked BetMines picks for this tab yet.</div>}
      <p className="count-line">{rows.length} ranked {rows.length === 1 ? 'pick' : 'picks'} · grouped by Accra day</p>
      {groupByDay(rows).map((group) => (
        <section className="feed" key={group.dateKey}>
          <div className="sec-h"><h2>{group.label}</h2><span>{group.rows.length} picks</span></div>
          {group.rows.map((row, index) => (
            <BetMinesCard
              key={`${row.id}-${row.market}-${row.pick}`}
              row={row}
              rank={index + 1}
              match={row.matchId ? byId[row.matchId] : undefined}
              slipIds={slipIds}
              onAdd={onAdd}
            />
          ))}
        </section>
      ))}
    </section>
  );
}

function BetMinesCard({
  row,
  rank,
  match,
  slipIds,
  onAdd,
}: {
  row: BetminesBoardRow;
  rank: number;
  match?: MatchCard;
  slipIds: string[];
  onAdd: (leg: SlipLeg) => void;
}) {
  const focus = match && row.market ? match.markets?.[row.market as MarketId] : null;
  const onSlip = Boolean(match && (slipIds.includes(match.id) || slipIds.some((id) => id.startsWith(`${match.id}:`))));
  const canAdd = Boolean(match && focus?.pick && allowsDisplayedPick(focus) && row.consensus);
  return (
    <article className="m">
      <div className="mh"><span>#{rank} · {row.league}</span><span>{kickoffLabel(row.kickoff)}</span></div>
      <div className="mt">{row.home} <em>vs</em> {row.away}</div>
      <div className="badges">
        <span className="badge confirm">Score {row.score != null ? row.score.toFixed(2) : '—'}</span>
        {row.consensus && <span className="badge kings">Consensus</span>}
        {row.passesStatsFilter && <span className="badge squad-confirm">Trends/stats filter</span>}
      </div>
      <p className="form-dna">Form {row.homeForm || '—'} / {row.awayForm || '—'} · FTS {fmtRate(row.homeFts)} / {fmtRate(row.awayFts)}</p>
      <p className="signal">Trend {fmtRate(row.trendPct)} · Advanced {fmtRate(row.advancedFreq)} · League align {fmtRate(row.leagueAlign)}{row.leagueAvgGoals != null ? ` · league ${row.leagueAvgGoals.toFixed(2)} gpg` : ''}</p>
      <div className="mr">
        <span className="mp">{row.label}{row.odds != null ? ` @ ${Number(row.odds).toFixed(2)}` : ''}</span>
        <span className="ag">{sitesAgreeLabel(row.agreeing, row.sources)}</span>
      </div>
      <div className="card-actions">
        <button
          className="chip on"
          type="button"
          disabled={!canAdd}
          onClick={() => {
            if (!match || !focus) return;
            const leg = matchToLeg(match, focus);
            if (leg) onAdd(leg);
          }}
        >
          {onSlip ? 'On slip' : canAdd ? 'Add consensus pick' : 'Waiting for consensus / cap'}
        </button>
      </div>
    </article>
  );
}

function groupByDay(rows: BetminesBoardRow[]) {
  const groups = new Map<string, BetminesBoardRow[]>();
  for (const row of rows) {
    const key = row.dateKey || 'unknown';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  return [...groups.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([dateKey, dayRows]) => ({
      dateKey,
      label: dateKey,
      rows: dayRows,
    }));
}

function dayBookedFeeds(feed: ConsensusFeed, tab: string, board?: BetminesBoards['consensusMarket']) {
  const days = board?.days || [];
  return days.map((day) => ({
    id: `betmines-${tab}-${day.dateKey}`,
    label: day.dateKey,
    feed: feed.bookedFeeds?.[`betmines-${tab}-${day.dateKey}`] as BookedFeed | undefined,
  }));
}

function fmtRate(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${Math.round(value * 100)}%`;
}
