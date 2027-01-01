import { useMemo, useState } from 'react';
import type { BetkingBoardRow, BookVariantId, ConsensusFeed, MarketConsensus, MatchCard } from '../types';
import { formatEdge, kickoffLabel } from '../lib/format';
import { matchToLeg } from '../lib/targets';
import type { SlipLeg } from '../slip';
import BookingBar from '../components/BookingBar';
import MarketInvestigationPanel from '../components/MarketInvestigation';
import { isSrlMatch } from '../../scripts/lib/srl';
import { preferredCappedMarket } from '../../scripts/lib/standing-rules';
import ConsensusMeta from '../components/ConsensusMeta';
import DnaBreakdown from '../components/DnaBreakdown';
import { sitesAgreeLabel } from '../lib/consensusDisplay';
import { allowsDisplayedPick } from '../../scripts/lib/standing-rules';
import { inDayScope, resolveScopedBookedFeed, type DayScope } from '../lib/dayScope';

export default function BetKingView({
  feed,
  matches,
  dayScope = 'today',
  slipIds,
  onAdd,
  onCopy,
}: {
  feed: ConsensusFeed;
  matches: MatchCard[];
  dayScope?: DayScope;
  slipIds: string[];
  onAdd: (leg: SlipLeg) => void;
  onCopy: (text: string, ok: string) => void;
}) {
  const [variant, setVariant] = useState<BookVariantId>('market');
  const board = useMemo(
    () => kingRows(feed, matches).filter((row) => inDayScope(row.kickoff, dayScope)),
    [feed, matches, dayScope],
  );
  const byId = useMemo(() => Object.fromEntries(matches.map((match) => [match.id, match])), [matches]);
  const booked = resolveScopedBookedFeed(feed.bookedFeeds, 'betking', dayScope);

  return (
    <section className="page">
      <div className="sec-h">
        <h2>BetKing <em>Picks</em></h2>
        <span>Live popular BetKing football · consensus agreement · Form/News/FTS DNA · SportyBet GH codes</span>
      </div>
      <BookingBar feed={booked} variant={variant} onVariant={setVariant} onCopy={onCopy} />
      {!booked?.code && !booked?.variants && <div className="empty">No live SportyBet GH BetKing code yet.</div>}
      {!board.length && <div className="empty">No live BetKing football picks on this slate.</div>}
      <p className="count-line">{board.length} BetKing {board.length === 1 ? 'pick' : 'picks'} · 0 SRL</p>
      <section className="feed">
        {board.map((row) => {
          const match = byId[row.id];
          const focus = focusMarket(match, row);
          const onSlip = slipIds.includes(row.id) || slipIds.some((id) => id.startsWith(`${row.id}:`));
          const favorite = favoriteLabel(row);
          const investigation = row.marketInvestigation || match?.marketInvestigation || null;
          return (
            <article className="m" key={`${row.betkingId}-${row.id}`}>
              <div className="mh"><span>{row.league}</span><span>{kickoffLabel(row.kickoff)}</span></div>
              <div className="mt">{row.home} <em>vs</em> {row.away}</div>
              <div className="badges">
                {row.popular && <span className="badge kings">Popular</span>}
                {row.dnaBadge && <span className="badge squad-confirm">{row.dnaBadge}</span>}
                {row.matched && <span className="badge confirm">Matched</span>}
              </div>
              {row.formSummary && <p className="form-dna">{row.formSummary}</p>}
              {row.ftsSummary && <p className="signal">{row.ftsSummary}</p>}
              {row.newsSummary && <p className="signal">{row.newsSummary}</p>}
              {investigation?.triggered && <MarketInvestigationPanel investigation={investigation} />}
              {match && <ConsensusMeta match={match} market={focus} />}
              {match && <DnaBreakdown match={match} market={focus} />}
              <div className="mr">
                <span className="mp">{focus?.label || row.consensusLabel || favorite || 'BetKing favorite'}{(focus?.sportyOdds ?? row.sportyOdds) ? ` @ ${Number(focus?.sportyOdds ?? row.sportyOdds).toFixed(2)}` : ''}</span>
                <span className="ag">{sitesAgreeLabel(focus?.agreeing ?? row.agreeing, focus?.sources ?? row.sources)}</span>
              </div>
              <div className="pe-meta">
                <span>BetKing <b>{row.betkingFavoriteOdds != null ? row.betkingFavoriteOdds.toFixed(2) : '—'}</b></span>
                <span>SportyBet <b>{row.sportyOdds != null ? row.sportyOdds.toFixed(2) : '—'}</b></span>
                <span>Odds gap <b>{row.oddsDelta != null ? row.oddsDelta.toFixed(2) : '—'}</b></span>
                <span>Value edge <b>{formatEdge(row.valueEdge)}</b></span>
                <span>Implied fav <b>{favorite || '—'}</b></span>
              </div>
              <div className="card-actions">
                <button
                  className="chip on"
                  type="button"
                  disabled={!match || !focus?.pick || row.excludeFromSlips || !allowsDisplayedPick(focus)}
                  onClick={() => {
                    if (!match || !focus) return;
                    const leg = matchToLeg(match, focus);
                    if (leg) onAdd(leg);
                  }}
                >
                  {onSlip ? 'On slip' : '+ Slip'}
                </button>
              </div>
            </article>
          );
        })}
      </section>
    </section>
  );
}

function kingRows(feed: ConsensusFeed, matches: MatchCard[]): BetkingBoardRow[] {
  if (feed.betKingBoard?.length) return feed.betKingBoard.filter((row) => !isSrlMatch(row));
  return matches
    .filter((match) => match.contributingSources?.includes('betking') || match.betking)
    .map((match) => match.betking || fallbackRow(match));
}

function fallbackRow(match: MatchCard): BetkingBoardRow {
  return {
    id: match.id,
    betkingId: match.id,
    home: match.home,
    away: match.away,
    league: match.league,
    kickoff: match.kickoff,
    matched: true,
    popular: false,
    betkingOdds: {},
    betkingFavorite: null,
    betkingFavoriteOdds: null,
    consensusPick: match.top?.pick || null,
    consensusLabel: match.top?.label || null,
    consensusMarket: match.top?.market || null,
    agreement: match.top?.agreement ?? null,
    sources: match.top?.sources ?? 0,
    agreeing: match.top?.agreeing ?? 0,
    sportyOdds: match.top?.sportyOdds ?? null,
    valueEdge: match.top?.valueEdge ?? null,
    oddsDelta: null,
    formSummary: match.squadVerdict?.formLine || null,
    ftsSummary: null,
    newsSummary: match.squadVerdict?.detail || null,
    dnaBadge: match.squadVerdict?.badge || null,
    booking: match.top?.booking || null,
    excludeFromSlips: Boolean(match.excludeFromSlips),
    marketInvestigation: match.marketInvestigation || null,
  };
}

function focusMarket(match: MatchCard | undefined, row: BetkingBoardRow): MarketConsensus | null {
  if (!match) return null;
  return preferredCappedMarket(match)
    || (row.consensusMarket && match.markets[row.consensusMarket as keyof MatchCard['markets']]?.pick
      ? match.markets[row.consensusMarket as keyof MatchCard['markets']]
      : match.top);
}

function favoriteLabel(row: BetkingBoardRow) {
  const pick = row.betkingFavorite?.pick;
  if (pick === 'home') return `${row.home} win`;
  if (pick === 'away') return `${row.away} win`;
  if (pick === 'draw') return 'Draw';
  return null;
}
