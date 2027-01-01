import { useEffect, useMemo, useState } from 'react';
import { bookSportyBetChunks, bookingFailureMessage } from '../lib/booking';
import { ChevronDown, Search } from 'lucide-react';
import type { BookedFeed, BookVariantId, ConsensusFeed, MarketConsensus, MarketFilter, MarketId, MatchCard } from '../types';
import { CARD_MARKETS, MARKET_FILTERS, marketFeedId, marketFeedLabel } from '../lib/markets';
import { formatEdge, kickoffLabel, pct, pctRate } from '../lib/format';
import { accraDateKey, groupRowsByAccraDay, inDayScope, marketDayFeedId, resolveScopedBookedFeed, type DayScope } from '../lib/dayScope';
import { marketView, matchToLeg } from '../lib/targets';
import type { SlipLeg } from '../slip';
import BookingBar from '../components/BookingBar';
import MarketInvestigationPanel from '../components/MarketInvestigation';
import { selectTopLocks } from '../../scripts/lib/locks';
import { bttsYesMarket, isNgPick } from '../../scripts/lib/avoid-ng';
import { preferredCappedMarket } from '../../scripts/lib/standing-rules';
import ConsensusMeta from '../components/ConsensusMeta';
import DnaBreakdown from '../components/DnaBreakdown';
import { sitesAgreeLabel } from '../lib/consensusDisplay';

type FeedChip = 'all' | 'safe' | 'value' | 'trap' | 'skip' | 'top' | 'squad' | 'hide-downgrade' | 'steam' | 'high-odds';

export default function BoardView({
  feed,
  matches,
  dayScope,
  slipIds,
  onAdd,
  onCopy,
}: {
  feed: ConsensusFeed;
  matches: MatchCard[];
  dayScope: DayScope;
  onDayScope?: (scope: DayScope) => void;
  slipIds: string[];
  onAdd: (leg: SlipLeg) => void;
  onCopy: (text: string, ok: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [market, setMarket] = useState<MarketFilter>('all');
  const [league, setLeague] = useState('all');
  const [chip, setChip] = useState<FeedChip>('all');
  const [visibleCount, setVisibleCount] = useState(24);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [bookVariant, setBookVariant] = useState<BookVariantId>('market');

  const leagues = useMemo(() => ['all', ...[...new Set(matches.map((match) => match.league).filter(Boolean))].sort((a, b) => a.localeCompare(b))], [matches]);
  const topModelsReady = (feed.topModelIds || []).length > 0;
  const locks = useMemo(() => selectTopLocks(matches, { today: accraDateKey(new Date()) || undefined, localDay: (date: Date) => accraDateKey(date) || '' }), [matches]);

  const visible = useMemo(() => {
    const now = new Date();
    const rows = matches.filter((match) => {
      const haystack = `${match.home} ${match.away} ${match.league}`.toLowerCase();
      if (query && !haystack.includes(query.toLowerCase())) return false;
      if (league !== 'all' && match.league !== league) return false;
      const ignoreDate = chip === 'skip' || chip === 'trap' || chip === 'steam' || chip === 'high-odds';
      if (!ignoreDate && !inDayScope(match.kickoff, dayScope, now)) return false;
      const focus = marketView(match, market);
      if (!focus?.pick) return false;
      if (market === 'betmines' && !match.betminesPick && !(feed.betminesBoards?.consensusMarket?.week || []).some((row) => row.matchId === match.id)) return false;
      if (chip === 'safe' && ((focus.sources || 0) < 2 || (focus.agreement || 0) < 0.8 || match.squadVerdict?.verdict === 'downgrade')) return false;
      if (chip === 'value' && match.marketInvestigation?.verdict !== 'value' && !((focus.sources || 0) >= 2 && (focus.valueEdge || 0) >= 0.01)) return false;
      if (chip === 'skip' && !match.chaos?.high) return false;
      if (chip === 'trap' && !match.trap?.alert) return false;
      if (chip === 'steam' && !match.steam?.confirmed) return false;
      if (chip === 'top' && topModelsReady && !topModelAgreement(match, focus, feed.topModelIds || [])) return false;
      if (chip === 'squad' && match.squadVerdict?.verdict !== 'confirm') return false;
      if (chip === 'hide-downgrade' && match.squadVerdict?.verdict === 'downgrade') return false;
      if (chip === 'high-odds' && !match.marketInvestigation?.triggered) return false;
      if (chip === 'safe' && match.marketInvestigation?.verdict === 'trap') return false;
      if (chip === 'value' && match.marketInvestigation?.verdict === 'trap') return false;
      return true;
    });
    return rows.sort((a, b) => {
      if (chip === 'skip') return (b.chaos?.score || 0) - (a.chaos?.score || 0) || a.kickoff.localeCompare(b.kickoff);
      const left = marketView(a, market);
      const right = marketView(b, market);
      if (chip === 'value') {
        const valueBoost = (match: MatchCard) => (match.marketInvestigation?.verdict === 'value' ? 1 : 0);
        return valueBoost(b) - valueBoost(a) || (right?.valueEdge || -99) - (left?.valueEdge || -99);
      }
      if (chip === 'high-odds') return a.kickoff.localeCompare(b.kickoff);
      return ((right?.sources || 0) >= 2 ? 1 : 0) - ((left?.sources || 0) >= 2 ? 1 : 0) || (right?.agreement || 0) - (left?.agreement || 0) || a.kickoff.localeCompare(b.kickoff);
    });
  }, [matches, query, league, dayScope, market, chip, topModelsReady, feed.topModelIds]);

  useEffect(() => { setVisibleCount(24); }, [query, league, dayScope, market, chip]);
  useEffect(() => { setBookVariant('market'); }, [market, chip]);

  const selectedFeedId = marketFeedId(market);
  const feedId = chip === 'steam' ? 'steam' : chip === 'value' ? 'value' : selectedFeedId;
  const showVariants = feedId === 'full' || feedId.startsWith('market-');
  const dayGroups = useMemo(() => groupRowsByAccraDay(visible), [visible]);
  const shownGroups = useMemo(() => {
    let remaining = visibleCount;
    const groups = [];
    for (const group of dayGroups) {
      if (remaining <= 0) break;
      const rows = group.rows.slice(0, remaining);
      remaining -= rows.length;
      groups.push({ ...group, rows });
    }
    return groups;
  }, [dayGroups, visibleCount]);

  return (
    <section className="page">
      <div className="sec-h">
        <h2>Match <em>Board</em></h2>
        <span>{visible.length} live consensus {visible.length === 1 ? 'match' : 'matches'}</span>
      </div>
      {chip === 'all' && dayScope === 'today' && market === 'all' && (
        <>
          <BookingBar feed={feed.bookedFeeds?.locks} onCopy={onCopy} />
          <section className="spot">
            {locks.map((match, index) => <LockCard key={match.id} match={match} rank={index + 1} />)}
          </section>
        </>
      )}
      <div className="chips market-chips">
        {MARKET_FILTERS.map((row) => (
          <button key={row.id} type="button" className={market === row.id ? 'chip on' : 'chip'} onClick={() => setMarket(row.id)}>{row.label}</button>
        ))}
      </div>
      <div className="book-market-card">
        <div className="sec-h">
          <h2>Book <em>{marketFeedLabel(market)}</em></h2>
          <span>Confidence, odds, kickoff, Safe, Balanced, Value, and Market slips</span>
        </div>
        <BookingBar
          feed={resolveScopedBookedFeed(feed.bookedFeeds, selectedFeedId, dayScope) || (dayScope === 'today' ? feed.bookedFeeds?.[selectedFeedId] : null)}
          variant={bookVariant}
          onVariant={setBookVariant}
          onCopy={onCopy}
        />
      </div>
      <div className="chips">
        <button type="button" className={chip === 'safe' ? 'chip y on' : 'chip y'} onClick={() => setChip(chip === 'safe' ? 'all' : 'safe')}>Safe</button>
        <button type="button" className={chip === 'value' ? 'chip y on' : 'chip y'} onClick={() => setChip(chip === 'value' ? 'all' : 'value')}>Value</button>
        <button type="button" className={chip === 'trap' ? 'chip trap on' : 'chip trap'} onClick={() => setChip(chip === 'trap' ? 'all' : 'trap')}>Trap</button>
        <button type="button" className={chip === 'skip' ? 'chip on' : 'chip'} onClick={() => setChip(chip === 'skip' ? 'all' : 'skip')}>Skip</button>
        <button type="button" className={chip === 'top' ? 'chip y on' : 'chip y'} onClick={() => setChip(chip === 'top' ? 'all' : 'top')}>Top Models Only</button>
        <button type="button" className={chip === 'squad' ? 'chip squad on' : 'chip squad'} onClick={() => setChip(chip === 'squad' ? 'all' : 'squad')}>Squad Intel</button>
        <button type="button" className={chip === 'high-odds' ? 'chip y on' : 'chip y'} onClick={() => setChip(chip === 'high-odds' ? 'all' : 'high-odds')}>High-Odds Intel</button>
        <button type="button" className={chip === 'hide-downgrade' ? 'chip on' : 'chip'} onClick={() => setChip(chip === 'hide-downgrade' ? 'all' : 'hide-downgrade')}>Hide Downgraded</button>
        <label className="search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search teams" /></label>
        <select value={league} onChange={(event) => setLeague(event.target.value)}>
          {leagues.map((name) => <option key={name} value={name}>{name === 'all' ? 'All leagues' : name}</option>)}
        </select>
        <span className="legend"><i className="agree" />agrees <i className="dissent" />dissents</span>
      </div>
      {chip === 'top' && !topModelsReady && <p className="baseline">Collecting baseline — Top Models Only unlocks after sources accumulate graded results.</p>}
      {feedId !== selectedFeedId && (
        <BookingBar feed={resolveScopedBookedFeed(feed.bookedFeeds, feedId, dayScope) || (dayScope === 'today' ? feed.bookedFeeds?.[feedId] : null)} variant={bookVariant} onVariant={showVariants ? setBookVariant : undefined} onCopy={onCopy} />
      )}
      {!visible.length && <div className="empty">No matches fit these filters.</div>}
      {shownGroups.map((group) => (
        <section className="day-group" key={group.dateKey}>
          <div className="day-group-h">
            <h3>{group.label}</h3>
            <span>{group.rows.length} {group.rows.length === 1 ? 'pick' : 'picks'} · Accra</span>
          </div>
          <DayGroupBook
            label={`${group.label} ${marketFeedLabel(market)}`}
            feed={dayBookedFeed(feed.bookedFeeds, selectedFeedId, group)}
            matches={group.rows}
            market={market}
            onCopy={onCopy}
          />
          <div className="feed">
            {group.rows.map((match) => (
              <FeedCard
                key={match.id}
                match={match}
                market={market}
                open={expanded === match.id}
                onToggle={() => setExpanded(expanded === match.id ? null : match.id)}
                onSlip={(focus) => {
                  const leg = matchToLeg(match, focus);
                  if (leg) onAdd(leg);
                }}
                onSlipAlready={slipIds.includes(match.id) || slipIds.some((id) => id.startsWith(match.id + ':'))}
              />
            ))}
          </div>
        </section>
      ))}
      {visible.length > visibleCount && <button className="more" type="button" onClick={() => setVisibleCount((count) => count + 24)}>Show more matches</button>}
    </section>
  );
}

function dayBookedFeed(
  bookedFeeds: Record<string, BookedFeed> | undefined,
  feedId: string,
  group: { dateKey: string; label: string },
) {
  const id = marketDayFeedId(feedId, group.dateKey);
  if (group.label === 'Today') return resolveScopedBookedFeed(bookedFeeds, feedId, 'today') || bookedFeeds?.[id] || null;
  if (group.label === 'Tomorrow') return resolveScopedBookedFeed(bookedFeeds, feedId, 'tomorrow') || bookedFeeds?.[id] || null;
  return bookedFeeds?.[id] || null;
}

function DayGroupBook({
  label,
  feed,
  matches,
  market,
  onCopy,
}: {
  label: string;
  feed: BookedFeed | null;
  matches: MatchCard[];
  market: MarketFilter;
  onCopy: (text: string, ok: string) => void;
}) {
  const [booking, setBooking] = useState(false);
  const [live, setLive] = useState<Array<{ code: string; loadUrl: string }>>([]);
  const [error, setError] = useState('');
  async function bookDay() {
    setBooking(true);
    setError('');
    try {
      const legs = matches.map((match) => {
        const focus = marketView(match, market);
        return focus ? matchToLeg(match, focus) : null;
      }).filter(Boolean) as SlipLeg[];
      setLive(await bookSportyBetChunks(legs));
    } catch (err) {
      setError(bookingFailureMessage(err));
    } finally {
      setBooking(false);
    }
  }
  return (
    <div className="day-book">
      <BookingBar feed={feed} onCopy={onCopy} />
      {!feed?.code && <p className="baseline day-book-note">No pre-booked {label} code yet.</p>}
      <div className="book-actions">
        <button className="chip on" type="button" onClick={bookDay} disabled={booking || !matches.length}>
          {booking ? 'Booking…' : `Book ${label}`}
        </button>
        {live.map((row) => (
          <a key={row.code} className="chip on" href={row.loadUrl} target="_blank" rel="noreferrer">{row.code}</a>
        ))}
      </div>
      {error && <p className="baseline day-book-note">{error}</p>}
    </div>
  );
}

function LockCard({ match, rank }: { match: MatchCard; rank: number }) {
  const top = preferredCappedMarket(match);
  return (
    <article className="lock">
      <span className="rank">#{rank} LOCK</span>
      <div className="lk-teams">{match.home}<small>vs {match.away}</small></div>
      <div className="lk-pick">{match.squadVerdict?.recommended?.label || top?.label}</div>
      <ConsensusMeta match={match} market={top} />
      <Badges match={match} />
      {top?.oddsException?.isException && <DnaBreakdown match={match} market={top} />}
      <div className="lk-foot">
        <span>SportyBet <b>{top?.sportyOdds ? top.sportyOdds.toFixed(2) : '—'}</b></span>
        <span>{sitesAgreeLabel(top?.agreeing, top?.sources)}</span>
        <span className="edge">{formatEdge(top?.valueEdge)} edge</span>
      </div>
    </article>
  );
}

function FeedCard({ match, market, open, onToggle, onSlip, onSlipAlready }: {
  match: MatchCard; market: MarketFilter; open: boolean; onToggle: () => void; onSlip: (focus: MarketConsensus) => void; onSlipAlready: boolean;
}) {
  const focus = match.trap?.alert && market === 'all' ? match.markets['1x2'] : marketView(match, market);
  const [cardMarket, setCardMarket] = useState<MarketId | null>(null);
  const [showAllMarkets, setShowAllMarkets] = useState(false);
  const detail = cardMarket === 'btts' ? bttsYesMarket(match) : cardMarket ? match.markets[cardMarket] : focus;
  const headline = open && cardMarket ? detail : focus;
  const recommended = !cardMarket && market === 'all' ? match.squadVerdict?.recommended : null;
  const recommendedMarket = recommended?.market ? match.markets[recommended.market as MarketId] : null;
  const dots = (recommendedMarket || headline)?.breakdown || [];
  const visiblePills = CARD_MARKETS.filter((row) => {
    const marketRow = row.id === 'btts' ? bttsYesMarket(match) : match.markets[row.id];
    return Boolean(marketRow?.pick) && !isNgPick(marketRow);
  });
  const corePills = visiblePills.filter((row) => ['1x2', 'dc', 'dnb', 'ou15', 'ou25', 'ou35', 'btts'].includes(row.id));
  const slipFocus = (open && cardMarket ? detail : recommendedMarket || headline) || focus;
  return (
    <article className="m">
      <button className="card-hit" type="button" onClick={onToggle}>
        <div className="mh"><span>{match.league}</span><span>{kickoffLabel(match.kickoff)}</span></div>
        <div className="mt">{match.home} <em>vs</em> {match.away}</div>
        <Badges match={match} />
        <FormDnaLine match={match} />
        <ConsensusMeta match={match} market={recommendedMarket || headline} />
        <DnaBreakdown match={match} market={recommendedMarket || headline} />
        {match.squadVerdict?.detail && <p className="signal">{match.squadVerdict.detail}</p>}
        <div className="mr">
          <span className="mp">{recommended ? `${recommended.label}${recommended.odds ? ` @ ${recommended.odds.toFixed(2)}` : ''}` : headline?.label || 'No pick'}</span>
          <div className="dots">
            {dots.slice(0, 18).map((row) => <i key={row.source} className={row.pick === (recommended?.pick || headline?.pick) ? '' : 'n'} />)}
          </div>
          <span className="ag">{sitesAgreeLabel((recommendedMarket || headline)?.agreeing, (recommendedMarket || headline)?.sources)}</span>
        </div>
        <div className="mf">
          <span>{sitesAgreeLabel((recommendedMarket || headline)?.agreeing, (recommendedMarket || headline)?.sources)}</span>
          <span>SportyBet <b>{(recommended?.odds || headline?.sportyOdds) ? Number(recommended?.odds || headline?.sportyOdds).toFixed(2) : '—'}</b></span>
          <span className="e">{formatEdge((recommendedMarket || headline)?.valueEdge)}</span>
          <ChevronDown size={16} className={open ? 'rot' : ''} />
        </div>
      </button>
      {match.marketInvestigation?.triggered && <MarketInvestigationPanel investigation={match.marketInvestigation} />}
      <div className="card-actions">
        <button className="chip on" type="button" disabled={!slipFocus?.pick} onClick={() => slipFocus && onSlip(slipFocus)}>{onSlipAlready ? 'On slip' : '+ Slip'}</button>
      </div>
      {open && (
        <>
          <div className="market-pills">
            {(showAllMarkets ? visiblePills : corePills).map((row) => (
              <button key={row.id} type="button" className={((cardMarket || focus?.market) === row.id) ? 'chip on' : 'chip'} onClick={() => setCardMarket(row.id)}>
                {row.label} · {(row.id === 'btts' ? bttsYesMarket(match) : match.markets[row.id])?.label}{(row.id === 'btts' ? bttsYesMarket(match) : match.markets[row.id])?.sportyOdds ? ` @ ${Number((row.id === 'btts' ? bttsYesMarket(match) : match.markets[row.id])?.sportyOdds).toFixed(2)}` : ''}
              </button>
            ))}
            {visiblePills.length > corePills.length && (
              <button className="chip" type="button" onClick={() => setShowAllMarkets((value) => !value)}>{showAllMarkets ? 'Fewer markets' : 'More markets'}</button>
            )}
          </div>
          <Breakdown match={match} focus={detail} />
          {match.trap?.alert && <p className="signal">{match.trap.reason}</p>}
          {match.steam?.confirmed && <p className="signal">Steam Confirmed · odds {match.steam.deltaOdds}</p>}
          {match.chaos?.high && <p className="signal">High chaos · disagreement {Math.round((match.chaos.score || 0) * 100)}%</p>}
          {match.highVig && <p className="signal">High Vig {match.vig1x2Pct?.toFixed(2)}% — 1X2 overround above 9.5%</p>}
          {match.pricingEdge?.note && <p className="signal">{match.pricingEdge.note}</p>}
          {match.dcAlternative && <p className="signal">{match.dcAlternative.reason}: {match.dcAlternative.label} @ {match.dcAlternative.odds.toFixed(2)}</p>}
        </>
      )}
    </article>
  );
}

function FormDnaLine({ match }: { match: MatchCard }) {
  const home = match.formDna?.home;
  const away = match.formDna?.away;
  if (!home?.last5 && !away?.last5) return null;
  return (
    <p className="form-dna">
      <span>{home?.last5 ? `${home.last5} · FTS ${pctRate(home.ftsRate)}` : 'Form —'}</span>
      <em>vs</em>
      <span>{away?.last5 ? `${away.last5} · FTS ${pctRate(away.ftsRate)}` : 'Form —'}</span>
    </p>
  );
}

function Badges({ match }: { match: MatchCard }) {
  const flags = match.pricingEdge?.flags;
  const streaks = (match.streaks || []).slice(0, 2);
  if (!streaks.length && !match.trap?.alert && !match.steam?.confirmed && !match.chaos?.high && !match.highVig && !match.betKings && !flags?.counter && !flags?.vetoed && !flags?.confirmed && !flags?.cupRotation && !match.squadVerdict?.badge) return null;
  return (
    <div className="badges">
      {match.squadVerdict?.badge && <span className={`badge squad-${match.squadVerdict.verdict || 'flag'}`}>{match.squadVerdict.badge}</span>}
      {streaks.map((row) => <span className="badge streak" key={`${row.team}-${row.type}-${row.count}`}>{row.label}</span>)}
      {match.betKings && <span className="badge kings">BetKings</span>}
      {match.highVig && <span className="badge vig">High Vig &gt;9.5%</span>}
      {flags?.counter && <span className="badge counter">Counter-Edge</span>}
      {flags?.vetoed && <span className="badge veto">Vetoed / Trap</span>}
      {flags?.confirmed && !match.betKings && <span className="badge confirm">BetEX Confirms</span>}
      {flags?.cupRotation && <span className="badge pivot">Cup Rotation → Goals</span>}
      {match.trap?.alert && <span className="badge trap">Trap Alert</span>}
      {match.steam?.confirmed && <span className="badge steam">Steam Confirmed</span>}
      {match.chaos?.high && <span className="badge chaos">High Chaos</span>}
    </div>
  );
}

function Breakdown({ match, focus }: { match: MatchCard; focus?: MarketConsensus | null }) {
  const ids = [...new Set([focus?.market, '1x2', 'dc', 'ou25', 'btts'].filter(Boolean))] as MarketId[];
  return (
    <div className="breakdown">
      {ids.map((id) => (
        <MarketBlock key={id} title={CARD_MARKETS.find((row) => row.id === id)?.label || id} market={match.markets[id]} />
      ))}
    </div>
  );
}

function MarketBlock({ title, market }: { title: string; market?: MarketConsensus }) {
  if (!market?.sources) return <section><h3>{title}</h3><p>No contributing sources.</p></section>;
  return (
    <section>
      <h3>{title} · {market.label} · {(market.sources || 0) < 2 ? 'Single source' : `${Math.round((market.agreement || 0) * 100)}%`}</h3>
      {market.breakdown.map((row) => (
        <div className="source-row" key={row.source}>
          <b>{row.name}</b>
          <span>{row.label}{row.predictedScore ? ` · ${row.predictedScore}` : ''}</span>
          <em>{pct(row.probability)}</em>
        </div>
      ))}
    </section>
  );
}

function topModelAgreement(match: MatchCard, focus: MarketConsensus | null | undefined, topModelIds: string[]) {
  if (!focus?.pick || !topModelIds.length) return false;
  return (focus.breakdown || []).filter((row) => topModelIds.includes(row.source) && row.pick === focus.pick).length >= 2;
}
