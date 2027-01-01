import { useMemo, useState } from 'react';
import type { BetexBoardRow, BookVariantId, ConsensusFeed, MatchCard } from '../types';
import { kickoffLabel } from '../lib/format';
import { matchToLeg } from '../lib/targets';
import type { SlipLeg } from '../slip';
import BookingBar from '../components/BookingBar';
import MarketInvestigationPanel from '../components/MarketInvestigation';
import { feedNotice, gmtDate, type PricingEdgeFeed } from '../../scripts/lib/pricing-edge';
import { isSrlMatch } from '../../scripts/lib/srl';
import ConsensusMeta from '../components/ConsensusMeta';
import DnaBreakdown from '../components/DnaBreakdown';
import { sitesAgreeLabel } from '../lib/consensusDisplay';
import { allowsDisplayedPick, capMarketView, preferredCappedMarket } from '../../scripts/lib/standing-rules';
import { inDayScope, resolveScopedBookedFeed, type DayScope } from '../lib/dayScope';

export default function BetExView({
  feed,
  matches,
  dayScope = 'today',
  edgeFeed,
  slipIds,
  onAdd,
  onCopy,
}: {
  feed: ConsensusFeed;
  matches: MatchCard[];
  dayScope?: DayScope;
  edgeFeed: PricingEdgeFeed | null;
  slipIds: string[];
  onAdd: (leg: SlipLeg) => void;
  onCopy: (text: string, ok: string) => void;
}) {
  const [variant, setVariant] = useState<BookVariantId>('market');
  const notice = feedNotice(edgeFeed, gmtDate());
  const board = useMemo(
    () => rowsForView(feed, edgeFeed, matches).filter((row) => inDayScope(row.kickoff, dayScope)),
    [feed, edgeFeed, matches, dayScope],
  );
  const approved = board.filter((row) => row.status === 'APPROVED');
  const pending = board.filter((row) => row.status === 'PENDING_TEAM_NEWS');
  const vetoed = board.filter((row) => row.status === 'VETOED');
  const byId = useMemo(() => Object.fromEntries(matches.map((match) => [match.id, match])), [matches]);

  return (
    <section className="page">
      <div className="sec-h">
        <h2>BetEX <em>Picks</em></h2>
        <span>Pricing Edge v1.1 · vig-free fair vs SportyBet · Stage 2 team news · cup-rotation goals</span>
      </div>
      {notice && <p className="baseline">{notice}</p>}
      {!edgeFeed && !board.length && <div className="empty">BetEX Picks feed is missing. Waiting for the hourly pricing-edge publish.</div>}
      <div className="pe-banner">
        <div><span>Approved legs</span><b>{approved.length}</b></div>
        <div><span>8-leg slip odds</span><b>{edgeFeed?.slip.totalOdds != null ? edgeFeed.slip.totalOdds.toFixed(2) : '—'}</b></div>
        <div><span>Stage</span><b>{(edgeFeed?.stage || '—').replaceAll('_', ' ')}</b></div>
        <div><span>Status</span><b>{(edgeFeed?.status || '—').replaceAll('_', ' ')}</b></div>
      </div>
      <BookingBar feed={resolveScopedBookedFeed(feed.bookedFeeds, 'betex', dayScope)} variant={variant} onVariant={setVariant} onCopy={onCopy} />
      <BookingBar feed={resolveScopedBookedFeed(feed.bookedFeeds, 'betex-slip', dayScope)} onCopy={onCopy} />
      {!resolveScopedBookedFeed(feed.bookedFeeds, 'betex', dayScope)?.code && !resolveScopedBookedFeed(feed.bookedFeeds, 'betex', dayScope)?.variants && (
        <div className="empty">No live SportyBet GH BetEX code yet.</div>
      )}
      <LegGroup title="Approved" rows={approved} byId={byId} slipIds={slipIds} onAdd={onAdd} />
      <LegGroup title="Pending Team News" rows={pending} byId={byId} slipIds={slipIds} onAdd={onAdd} />
      <LegGroup title="Vetoed" rows={vetoed} byId={byId} slipIds={slipIds} onAdd={onAdd} />
    </section>
  );
}

function LegGroup({
  title,
  rows,
  byId,
  slipIds,
  onAdd,
}: {
  title: string;
  rows: BetexBoardRow[];
  byId: Record<string, MatchCard>;
  slipIds: string[];
  onAdd: (leg: SlipLeg) => void;
}) {
  return (
    <div className="pe-group">
      <div className="sec-h"><h2>{title}</h2><span>{rows.length} {rows.length === 1 ? 'leg' : 'legs'}</span></div>
      {!rows.length && <div className="empty">No {title.toLowerCase()} BetEX legs on this slate.</div>}
      <section className="feed">
        {rows.map((row) => {
          const match = row.matchId ? byId[row.matchId] : null;
          const investigation = row.marketInvestigation || match?.marketInvestigation || null;
          const rawMarket = row.market && match?.markets?.[row.market as keyof MatchCard['markets']]
            ? match.markets[row.market as keyof MatchCard['markets']]
            : match?.top;
          const market = match ? (capMarketView(match, rawMarket || null) || preferredCappedMarket(match)) : rawMarket;
          const onSlip = Boolean(row.matchId && (slipIds.includes(row.matchId) || slipIds.some((id) => id.startsWith(`${row.matchId}:`))));
          return (
            <article className={row.cupRotation ? 'm pe-leg pivot' : 'm pe-leg'} key={`${row.eventId}-${row.selection}-${row.status}`}>
              <div className="mh">
                <span>{row.league || 'Football'}</span>
                <span>{row.kickoff ? kickoffLabel(row.kickoff) : `${row.kickoffGmt || '—'} GMT`}</span>
              </div>
              <div className="mt">{row.home} <em>vs</em> {row.away}</div>
              <div className="badges">
                {row.dnaBadge && <span className="badge squad-confirm">{row.dnaBadge}</span>}
                {row.onSlip && <span className="badge kings">8-leg slip</span>}
                {row.cupRotation && <span className="badge pivot">Cup Rotation → Goals</span>}
                {row.tier && <span className="badge confirm">{row.tier}</span>}
                {(row.rules || []).map((rule) => <span className="badge confirm" key={rule}>{rule}</span>)}
              </div>
              {match && <ConsensusMeta match={match} market={market} />}
              {match && <DnaBreakdown match={match} market={market} />}
              <div className="mr">
                <span className="mp">{market?.label || row.selectionLabel}{(market?.sportyOdds ?? row.odds) != null ? ` @ ${Number(market?.sportyOdds ?? row.odds).toFixed(2)}` : ''}</span>
                <span className="ag">{sitesAgreeLabel(market?.agreeing ?? row.sources, market?.sources ?? row.sources)}</span>
              </div>
              <div className="pe-meta">
                <span>SportyBet <b>{row.sportyOdds != null ? Number(row.sportyOdds).toFixed(2) : '—'}</b></span>
                <span>Model fair <b>{pct(row.fairImpliedProb)}</b></span>
                <span>Market implied <b>{pct(row.marketImpliedProb)}</b></span>
                <span>Pricing edge <b>{row.pricingEdgePct != null ? `${row.pricingEdgePct > 0 ? '+' : ''}${row.pricingEdgePct}%` : '—'}</b></span>
                <span>1X2 vig <b>{row.vig1x2Pct != null ? `${row.vig1x2Pct.toFixed(2)}%` : '—'}</b></span>
              </div>
              {row.formSummary && <p className="form-dna">{row.formSummary}</p>}
              {row.ftsSummary && <p className="signal">{row.ftsSummary}</p>}
              {row.newsSummary && <p className="signal">{row.newsSummary}</p>}
              {row.teamNewsNotes && <p className="signal">Stage 2: {row.teamNewsNotes}</p>}
              {!!row.boosters.length && <p className="signal">Boosters: {row.boosters.join(' · ')}</p>}
              {!!row.vetoReasons.length && <p className="signal">{row.vetoReasons.join(' · ')}</p>}
              {row.details[0] && <p className="signal">{row.details[0]}</p>}
              {row.pricingEdgeNote && <p className="signal">{row.pricingEdgeNote}</p>}
              {investigation?.triggered && <MarketInvestigationPanel investigation={investigation} />}
              <div className="card-actions">
                <button
                  className="chip on"
                  type="button"
                  disabled={!match || !market?.pick || row.status === 'VETOED' || !allowsDisplayedPick(market)}
                  onClick={() => {
                    if (!match || !market) return;
                    const focus = row.pick && market.pick !== row.pick ? { ...market, pick: row.pick, label: row.selectionLabel } : market;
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
    </div>
  );
}

function rowsForView(feed: ConsensusFeed, edgeFeed: PricingEdgeFeed | null, matches: MatchCard[]): BetexBoardRow[] {
  if (feed.betexBoard?.length) return feed.betexBoard.filter((row) => !isSrlMatch(row));
  return (edgeFeed?.legs || [])
    .filter((leg) => !isSrlMatch(leg))
    .map((leg) => ({
      eventId: leg.eventId,
      matchId: matches.find((match) => match.id === leg.eventId)?.id || null,
      home: leg.home,
      away: leg.away,
      league: leg.league,
      kickoff: matches.find((match) => match.id === leg.eventId)?.kickoff || null,
      kickoffGmt: leg.kickoffGmt,
      selection: leg.selection,
      selectionLabel: leg.selectionLabel,
      odds: leg.odds,
      sportyOdds: leg.odds,
      fairImpliedProb: leg.fairImpliedProb,
      marketImpliedProb: leg.odds && leg.odds > 1 ? 1 / leg.odds : null,
      pricingEdgePct: null,
      vig1x2Pct: leg.vig1x2Pct,
      rules: leg.rules,
      tags: leg.tags,
      details: leg.details,
      tier: leg.tier,
      status: leg.status,
      vetoReasons: leg.vetoReasons,
      boosters: leg.boosters,
      teamNewsNotes: leg.teamNewsNotes,
      cup: leg.cup,
      cupRotation: (leg.rules || []).includes('RULE_CUP_ROTATION_GOALS'),
      onSlip: Boolean(edgeFeed?.slip.legs.some((row) => row.eventId === leg.eventId)),
      market: null,
      pick: null,
      agreement: null,
      sources: 0,
      booking: null,
      formSummary: null,
      ftsSummary: null,
      newsSummary: null,
      dnaBadge: null,
      pricingEdgeNote: null,
      marketInvestigation: matches.find((match) => match.id === leg.eventId)?.marketInvestigation || null,
      matched: matches.some((match) => match.id === leg.eventId),
    }));
}

function pct(value?: number | null) {
  return value == null ? '—' : `${Math.round(value * 1000) / 10}%`;
}
