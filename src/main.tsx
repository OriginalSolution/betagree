import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChevronDown, Search } from 'lucide-react';
import { buildSlip, removeLeg, replaceLeg, RISK_PROFILES, type Slip } from '../scripts/lib/slip';
import { applyPricingEdge, betKingsMatches, feedNotice, gmtDate, normalizePricingEdgeFeed, type PricingEdgeFeed, type PricingEdgeLeg } from '../scripts/lib/pricing-edge';
import { selectTopLocks } from '../scripts/lib/locks';
import type { BookedFeed, BookVariantId, ConsensusFeed, MarketConsensus, MarketFilter, MarketId, MatchCard } from './types';
import './styles.css';

type DateFilter = 'today' | 'tomorrow' | 'all';
type Tab = 'today' | 'tomorrow' | 'value' | 'streaks' | 'betex' | 'betkings' | 'slip' | 'skip' | 'sources' | 'results';
type FeedChip = 'all' | 'trap' | 'steam' | 'top' | 'streaks' | 'squad' | 'hide-downgrade';

const MARKET_FILTERS: { id: MarketFilter; label: string }[] = [
  { id: 'all', label: 'All / Top Locks' },
  { id: '1x2', label: '1X2' },
  { id: 'dc', label: 'Double Chance' },
  { id: 'dnb', label: 'Draw No Bet' },
  { id: 'ou15', label: 'O/U 1.5' },
  { id: 'ou25', label: 'O/U 2.5' },
  { id: 'ou35', label: 'O/U 3.5' },
  { id: 'btts', label: 'BTTS' },
  { id: 'ht', label: '1st Half' },
  { id: 'team', label: 'Team Goals' },
  { id: 'combos', label: 'Combos' },
];

const FILTER_MARKETS: Record<MarketFilter, MarketId[]> = {
  all: ['1x2', 'dc', 'ou25', 'btts'],
  '1x2': ['1x2'],
  dc: ['dc'],
  dnb: ['dnb'],
  ou15: ['ou15'],
  ou25: ['ou25'],
  ou35: ['ou35'],
  btts: ['btts'],
  ht: ['ht1x2', 'htdc', 'htou05', 'htou15'],
  team: ['homeOu05', 'homeOu15', 'awayOu05', 'awayOu15'],
  combos: ['combo1x2Btts', 'comboOu25Btts', 'combo1x2Ou25', 'comboDcBtts', 'comboDcOu15', 'comboDcOu25'],
};

const BOOK_VARIANT_PILLS: { id: BookVariantId; label: string }[] = [
  { id: 'market', label: 'Market' },
  { id: 'oddsAsc', label: 'Odds ↑' },
  { id: 'oddsDesc', label: 'Odds ↓' },
  { id: 'confidence', label: 'Confidence' },
  { id: 'kickoff', label: 'Kickoff' },
];

const CARD_MARKETS: { id: MarketId; label: string }[] = [
  { id: '1x2', label: '1X2' },
  { id: 'dc', label: 'DC' },
  { id: 'dnb', label: 'DNB' },
  { id: 'ou15', label: 'O1.5' },
  { id: 'ou25', label: 'O2.5' },
  { id: 'ou35', label: 'O3.5' },
  { id: 'btts', label: 'BTTS' },
  { id: 'ht1x2', label: 'HT 1X2' },
  { id: 'htdc', label: 'HT DC' },
  { id: 'htou05', label: 'HT 0.5' },
  { id: 'htou15', label: 'HT 1.5' },
  { id: 'homeOu05', label: 'Home 0.5' },
  { id: 'homeOu15', label: 'Home 1.5' },
  { id: 'awayOu05', label: 'Away 0.5' },
  { id: 'awayOu15', label: 'Away 1.5' },
  { id: 'combo1x2Btts', label: '1X2+BTTS' },
  { id: 'comboOu25Btts', label: 'O2.5+BTTS' },
  { id: 'combo1x2Ou25', label: '1X2+O2.5' },
  { id: 'comboDcBtts', label: 'DC+BTTS' },
  { id: 'comboDcOu15', label: 'DC+O1.5' },
  { id: 'comboDcOu25', label: 'DC+O2.5' },
];

function App() {
  const [feed, setFeed] = useState<ConsensusFeed | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('today');
  const [query, setQuery] = useState('');
  const [sourceQuery, setSourceQuery] = useState('');
  const [market, setMarket] = useState<MarketFilter>('all');
  const [minAgreement, setMinAgreement] = useState(0);
  const [valueOnly, setValueOnly] = useState(false);
  const [date, setDate] = useState<DateFilter>('today');
  const [league, setLeague] = useState('all');
  const [visibleCount, setVisibleCount] = useState(24);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [chip, setChip] = useState<FeedChip>('all');
  const [bookVariant, setBookVariant] = useState<BookVariantId>('market');
  const [targetOdds, setTargetOdds] = useState(5);
  const [customTarget, setCustomTarget] = useState('5');
  const [profile, setProfile] = useState('balanced');
  const [slip, setSlip] = useState<Slip | null>(null);
  const [notice, setNotice] = useState('');
  const [edgeFeed, setEdgeFeed] = useState<PricingEdgeFeed | null>(null);
  const [edgeError, setEdgeError] = useState('');

  useEffect(() => {
    fetch('/data/consensus.json', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data: ConsensusFeed) => {
        if (!Array.isArray(data.matches)) throw new Error('Consensus feed is empty');
        setFeed(data);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));

    fetch('/data/pricing-edge.json', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((data: unknown) => {
        const normalized = normalizePricingEdgeFeed(data);
        if (!normalized) throw new Error('BetEX Picks feed is empty');
        setEdgeFeed(normalized);
      })
      .catch((err: Error) => setEdgeError(err.message));
  }, []);

  const matches = useMemo(() => applyPricingEdge(feed?.matches || [], edgeFeed) as MatchCard[], [feed, edgeFeed]);
  const kings = useMemo(() => betKingsMatches(matches), [matches]);
  const edgeNotice = feedNotice(edgeFeed, gmtDate());

  const leagues = useMemo(() => {
    const names = new Set((feed?.matches || []).map((match) => match.league).filter(Boolean));
    return ['all', ...[...names].sort((a, b) => a.localeCompare(b))];
  }, [feed]);

  const topModelsReady = (feed?.topModelIds || []).length > 0;
  const visible = useMemo(() => {
    const now = new Date();
    const today = localDay(now);
    const tomorrow = localDay(new Date(now.getTime() + 86400000));
    const skipMode = tab === 'skip';
    const streakMode = tab === 'streaks' || chip === 'streaks';
    const rows = matches.filter((match) => {
      const haystack = `${match.home} ${match.away} ${match.league}`.toLowerCase();
      if (query && !haystack.includes(query.toLowerCase())) return false;
      if (league !== 'all' && match.league !== league) return false;
      const kickoffDay = localDay(new Date(match.kickoff));
      const ignoreDate = skipMode || streakMode || chip === 'trap' || chip === 'steam';
      if (!ignoreDate && date === 'today' && kickoffDay !== today) return false;
      if (!ignoreDate && date === 'tomorrow' && kickoffDay !== tomorrow) return false;
      const focus = streakMode ? streakMarketView(match) : marketView(match, market);
      if (!focus?.pick) return false;
      if (minAgreement > 0 && ((focus.sources || 0) < 2 || (focus.agreement || 0) * 100 < minAgreement)) return false;
      if (valueOnly && !hasPositiveEdge(focus)) return false;
      if (skipMode && !match.chaos?.high) return false;
      if (streakMode && !(match.streaks || []).length) return false;
      if (chip === 'trap' && !match.trap?.alert) return false;
      if (chip === 'steam' && !match.steam?.confirmed) return false;
      if (chip === 'top' && topModelsReady && !topModelAgreement(match, focus, feed?.topModelIds || [])) return false;
      if (chip === 'squad' && match.squadVerdict?.verdict !== 'confirm') return false;
      if (chip === 'hide-downgrade' && match.squadVerdict?.verdict === 'downgrade') return false;
      if (minAgreement === 80 && match.squadVerdict?.verdict === 'downgrade') return false;
      return true;
    });
    return rows.sort((a, b) => {
      if (skipMode) return (b.chaos?.score || 0) - (a.chaos?.score || 0) || a.kickoff.localeCompare(b.kickoff);
      if (streakMode) {
        const left = streakMarketView(a);
        const right = streakMarketView(b);
        return (b.streakScore || 0) - (a.streakScore || 0) || (right?.agreement || 0) - (left?.agreement || 0) || a.kickoff.localeCompare(b.kickoff);
      }
      const left = marketView(a, market);
      const right = marketView(b, market);
      if (valueOnly) return (right?.valueEdge || -99) - (left?.valueEdge || -99);
      const leftMulti = (left?.sources || 0) >= 2 ? 1 : 0;
      const rightMulti = (right?.sources || 0) >= 2 ? 1 : 0;
      return rightMulti - leftMulti || (right?.agreement || 0) - (left?.agreement || 0) || a.kickoff.localeCompare(b.kickoff);
    });
  }, [feed, matches, query, league, date, market, minAgreement, valueOnly, tab, chip, topModelsReady]);

  useEffect(() => { setVisibleCount(24); }, [query, league, date, market, minAgreement, valueOnly, tab, chip]);
  useEffect(() => { setBookVariant('market'); }, [market, tab, valueOnly, chip]);

  const sources = useMemo(() => Object.entries(feed?.sources || {}), [feed]);
  const healthy = sources.filter(([, source]) => source.ok);
  const locks = useMemo(() => selectTopLocks(matches, { today: localDay(new Date()), localDay }), [matches]);
  const highConsensus = feed?.highConsensusPicks ?? 0;
  const topEdge = Math.max(0, ...matches.map((match) => ((match.top?.sources || 0) >= 2 && (match.top?.agreement || 0) >= 0.65 ? match.top?.valueEdge || 0 : 0)));
  const filteredSources = sources.filter(([, source]) => `${source.name} ${source.category || ''}`.toLowerCase().includes(sourceQuery.toLowerCase()));
  const leaderboard = [...sources].sort((a, b) => (b[1].graded || 0) - (a[1].graded || 0) || (b[1].hitRate || -1) - (a[1].hitRate || -1) || Number(b[1].ok) - Number(a[1].ok) || a[1].name.localeCompare(b[1].name));

  function openTab(next: Tab) {
    setTab(next);
    if (next === 'today') { setDate('today'); setValueOnly(false); }
    if (next === 'tomorrow') { setDate('tomorrow'); setValueOnly(false); }
    if (next === 'value') { setDate('all'); setValueOnly(true); }
    if (next === 'streaks') { setDate('all'); setValueOnly(false); setChip('all'); setMarket('all'); }
    if (next === 'skip') { setDate('all'); setValueOnly(false); setChip('all'); }
  }

  function generateSlip(nextTarget = targetOdds, nextProfile = profile) {
    if (!feed) return;
    setSlip(buildSlip(matches, { targetOdds: nextTarget, profile: nextProfile }));
  }

  async function copyText(text: string, ok: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(ok);
      window.setTimeout(() => setNotice(''), 1800);
    } catch {
      setNotice('Copy failed — select the text manually.');
    }
  }

  return (
    <div className="app">
      <header>
        <div className="brand"><div className="logo">B</div><b>Bet<span>Agree</span></b></div>
        <nav>
          <button className={tab === 'today' ? 'on' : ''} onClick={() => openTab('today')}>Today</button>
          <button className={tab === 'tomorrow' ? 'on' : ''} onClick={() => openTab('tomorrow')}>Tomorrow</button>
          <button className={tab === 'value' ? 'on' : ''} onClick={() => openTab('value')}>Value Edge</button>
          <button className={tab === 'streaks' ? 'on' : ''} onClick={() => openTab('streaks')}>Streaks</button>
          <button className={tab === 'betex' ? 'on' : ''} onClick={() => openTab('betex')}>BetEX Picks</button>
          <button className={tab === 'betkings' ? 'on' : ''} onClick={() => openTab('betkings')}>BetKings</button>
          <button className={tab === 'slip' ? 'on' : ''} onClick={() => openTab('slip')}>Slip</button>
          <button className={tab === 'skip' ? 'on' : ''} onClick={() => openTab('skip')}>Skip List</button>
          <button className={tab === 'sources' ? 'on' : ''} onClick={() => openTab('sources')}>Sources</button>
          <button className={tab === 'results' ? 'on' : ''} onClick={() => openTab('results')}>Results</button>
        </nav>
        <div className="live"><i />{healthy.length} Sources Live</div>
      </header>

      <main>
        {loading && <div className="empty">Loading consensus feed…</div>}
        {error && <div className="error">Consensus feed: {error}</div>}
        {notice && <div className="notice">{notice}</div>}

        {tab !== 'sources' && tab !== 'results' && tab !== 'slip' && tab !== 'betex' && tab !== 'betkings' && feed && (
          <>
            {tab === 'today' && chip === 'all' && (
              <>
                <div className="sec-h">
                  <h2>Top Consensus <em>Locks</em> Today</h2>
                  <span>{new Date(feed.fetchedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · highest model agreement</span>
                </div>
                <BookingBar feed={feed.bookedFeeds?.locks} onCopy={copyText} />
                <section className="spot">
                  {locks.map((match, index) => <LockCard key={match.id} match={match} rank={index + 1} gold={index === 2} />)}
                  {!locks.length && <div className="empty">No multi-source locks in the current feed.</div>}
                </section>
              </>
            )}

            {tab === 'skip' && (
              <div className="sec-h">
                <h2>Skip List <em>/ High Chaos</em></h2>
                <span>Split, high-entropy fixtures to leave alone</span>
              </div>
            )}

            {tab === 'streaks' && (
              <div className="sec-h">
                <h2>BetExplorer <em>Streaks</em></h2>
                <span>Winning, unbeaten, and goals streaks matched onto the live board</span>
              </div>
            )}

            <div className="chips">
              <span className="lbl">{tab === 'skip' ? 'Chaos Feed' : 'Match Feed'}</span>
              {MARKET_FILTERS.map((row) => (
                <button
                  key={row.id}
                  className={market === row.id && !valueOnly && minAgreement === 0 && tab !== 'streaks' ? 'chip on' : 'chip'}
                  onClick={() => { setMarket(row.id); setMinAgreement(0); if (row.id !== 'all') setValueOnly(false); }}
                >
                  {row.label}
                </button>
              ))}
              <button className={minAgreement === 80 ? 'chip y on' : 'chip y'} onClick={() => setMinAgreement(minAgreement === 80 ? 0 : 80)}>80%+ Only</button>
              <button className={valueOnly ? 'chip y on' : 'chip y'} onClick={() => setValueOnly((value) => !value)}>Value Edge</button>
              <button className={chip === 'trap' ? 'chip trap on' : 'chip trap'} onClick={() => setChip(chip === 'trap' ? 'all' : 'trap')}>Trap Alert</button>
              <button className={chip === 'steam' ? 'chip steam on' : 'chip steam'} onClick={() => setChip(chip === 'steam' ? 'all' : 'steam')}>Steam Confirmed</button>
              <button className={chip === 'top' ? 'chip y on' : 'chip y'} onClick={() => setChip(chip === 'top' ? 'all' : 'top')}>Top Models Only</button>
              <button className={chip === 'squad' ? 'chip squad on' : 'chip squad'} onClick={() => setChip(chip === 'squad' ? 'all' : 'squad')}>Confirmed XI / Full Strength</button>
              <button className={chip === 'hide-downgrade' ? 'chip on' : 'chip'} onClick={() => setChip(chip === 'hide-downgrade' ? 'all' : 'hide-downgrade')}>Hide Downgraded</button>
              <button className={chip === 'streaks' || tab === 'streaks' ? 'chip y on' : 'chip y'} onClick={() => { if (tab === 'streaks') return; setChip(chip === 'streaks' ? 'all' : 'streaks'); }}>Streaks</button>
              <label className="search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search teams" /></label>
              <select value={league} onChange={(event) => setLeague(event.target.value)}>
                {leagues.map((name) => <option key={name} value={name}>{name === 'all' ? 'All leagues' : name}</option>)}
              </select>
              <span className="legend"><i className="agree" />agrees <i className="dissent" />dissents</span>
            </div>

            {feed.history?.odds === 'collecting' && <p className="baseline">Collecting baseline odds — Steam Confirmed appears after the next scheduled refresh.</p>}
            {chip === 'top' && !topModelsReady && <p className="baseline">Collecting baseline — Top Models Only unlocks after sources accumulate graded results.</p>}
            {chip === 'steam' && feed.history?.odds !== 'collecting' && <p className="baseline">Steam Confirmed appears only after SportyBet odds shorten meaningfully in the consensus direction.</p>}

            <BookingBar
              feed={feed.bookedFeeds?.[currentFeedId(tab, market, valueOnly, chip)]}
              variant={bookVariant}
              onVariant={showBookVariants(tab, market, valueOnly, chip) ? setBookVariant : undefined}
              onCopy={copyText}
            />
            <p className="count">{visible.length} {visible.length === 1 ? 'match' : 'matches'}</p>
            {!visible.length && <div className="empty">{emptyFeedMessage(tab, chip)}</div>}
            <section className="feed">
              {visible.slice(0, visibleCount).map((match) => {
                const booked = resolveBookedFeed(feed.bookedFeeds?.[currentFeedId(tab, market, valueOnly, chip)], showBookVariants(tab, market, valueOnly, chip) ? bookVariant : 'market');
                return (
                <FeedCard
                  key={match.id}
                  match={match}
                  market={market}
                  open={expanded === match.id}
                  onToggle={() => setExpanded(expanded === match.id ? null : match.id)}
                  booked={booked}
                  streakMode={tab === 'streaks' || chip === 'streaks'}
                  onCopy={() => copyText(matchShareText(match, market, booked), 'Pick copied')}
                />
                );
              })}
            </section>
            {visible.length > visibleCount && <button className="more" onClick={() => setVisibleCount((count) => count + 24)}>Show more matches</button>}
          </>
        )}

        {tab === 'betex' && (
          <BetExPanel feed={edgeFeed} error={edgeError} notice={edgeNotice} onCopy={copyText} />
        )}

        {tab === 'betkings' && (
          <BetKingsPanel matches={kings} notice={edgeNotice} missing={!edgeFeed && !edgeError} />
        )}

        {tab === 'slip' && feed && (
          <section className="sources-panel">
            <div className="sec-h"><h2>Smart Acca <em>/ Slip Builder</em></h2><span>Highest-agreement picks across distinct matches</span></div>
            <div className="slip-controls">
              {[2, 5, 10].map((value) => (
                <button key={value} className={targetOdds === value ? 'chip on' : 'chip'} onClick={() => { setTargetOdds(value); setCustomTarget(String(value)); }}>{value}x</button>
              ))}
              <label className="search slim">Custom<input value={customTarget} onChange={(event) => setCustomTarget(event.target.value)} /></label>
              {Object.values(RISK_PROFILES).map((row) => (
                <button key={row.id} className={profile === row.id ? 'chip y on' : 'chip y'} onClick={() => setProfile(row.id)}>{row.label}</button>
              ))}
              <button className="chip on" onClick={() => generateSlip(Number(customTarget) || targetOdds, profile)}>Build slip</button>
            </div>
            <div className="acca-books">
              {Object.values(RISK_PROFILES).map((row) => (
                <article className="acca-card" key={row.id}>
                  <b>{row.label}</b>
                  <BookingBar feed={feed.bookedFeeds?.[`acca-${row.id}`]} onCopy={copyText} />
                </article>
              ))}
            </div>
            {!slip && <div className="empty">Choose a target multiplier and risk profile, then build a slip from live consensus.</div>}
            {slip && (
              <div className="slip">
                <BookingBar feed={bookedSlipFeed(feed.bookedFeeds, slip)} onCopy={copyText} />
                <div className="slip-sum">
                  <div><span>Combined odds</span><b>{slip.combinedOdds?.toFixed(2) ?? '—'}</b></div>
                  <div><span>Blended win</span><b>{slip.blendedWin == null ? '—' : `${Math.round(slip.blendedWin * 1000) / 10}%`}</b></div>
                  <div><span>Target</span><b>{slip.hitTarget ? 'Reached' : `${slip.targetOdds}x`}</b></div>
                </div>
                {!slip.legs.length && <div className="empty">No legs fit this risk profile in the current feed.</div>}
                {slip.legs.map((leg) => (
                  <article className="slip-leg" key={leg.matchId}>
                    <div>
                      <b>{leg.home} vs {leg.away}</b>
                      <span>{leg.league} · {leg.label} · {Math.round(leg.agreement * 100)}% agree · {leg.odds.toFixed(2)}</span>
                    </div>
                    <div className="slip-actions">
                      <button className="chip" onClick={() => setSlip(replaceLeg(slip, matches, leg.matchId))}>Swap</button>
                      <button className="chip" onClick={() => setSlip(removeLeg(slip, leg.matchId))}>Remove</button>
                    </div>
                  </article>
                ))}
                {!!slip.legs.length && <ShareRow text={slipShareText(slip, bookedSlipFeed(feed.bookedFeeds, slip))} onCopy={() => copyText(slipShareText(slip, bookedSlipFeed(feed.bookedFeeds, slip)), 'Slip copied')} copyLabel="Copy Slip" />}
              </div>
            )}
          </section>
        )}

        {tab === 'sources' && feed && (
          <section className="sources-panel">
            <div className="sec-h"><h2>Sources <em>& Coverage</em></h2><span>{healthy.length} of {sources.length} registered sources contributed · {independentVoiceCount(sources)} independent voices</span></div>
            <div className="sec-h"><h2>Model <em>Leaderboard</em></h2><span>{feed.accuracy?.gradedMatches ? `${feed.accuracy.gradedMatches} graded matches` : 'Tracking — awaiting finished results'}</span></div>
            <div className="leaderboard">
              {leaderboard.map(([id, source], index) => (
                <article key={id} className="leader-row">
                  <b>{source.graded ? `#${index + 1} ` : ''}{source.name}</b>
                  <span>{source.graded ? `${source.graded} graded · ${Math.round((source.hitRate || 0) * 100)}% hit` : 'Tracking — awaiting finished results'}</span>
                  <em>Weight {(source.weight ?? 1).toFixed(2)}</em>
                </article>
              ))}
            </div>
            <label className="search"><Search size={15} /><input value={sourceQuery} onChange={(event) => setSourceQuery(event.target.value)} placeholder="Filter sources" /></label>
            <div className="source-grid">
              {filteredSources.map(([id, source]) => (
                <article key={id} className="source-card">
                  <div><b>{source.name}</b><span className="chip">{source.category || 'statistical model'}</span></div>
                  <dl>
                    <div><dt>Status</dt><dd className={source.ok ? 'ok' : 'bad'}>{source.ok ? 'Live' : friendlyError(source.error)}</dd></div>
                    <div><dt>Fixtures</dt><dd>{source.ok ? source.count : '—'}</dd></div>
                    <div><dt>Weight</dt><dd>{(source.weight ?? 1).toFixed(2)}</dd></div>
                    <div><dt>Record</dt><dd>{source.graded ? `${Math.round((source.hitRate || 0) * 100)}% · ${source.graded}` : 'Tracking'}</dd></div>
                    <div><dt>Group</dt><dd>{source.sisterGroup || 'Independent'}</dd></div>
                  </dl>
                </article>
              ))}
            </div>
          </section>
        )}

        {tab === 'results' && (
          <section className="sources-panel">
            <div className="sec-h"><h2>Results</h2><span>Graded from ESPN final scores</span></div>
            {!feed?.accuracy?.recent?.length && <div className="empty">Tracking upcoming picks. Hit rates stay blank until saved consensus snapshots are graded against finished scores.</div>}
            <div className="leaderboard">
              {(feed?.accuracy?.recent || []).map((row) => (
                <article key={row.id} className="leader-row">
                  <b>{row.home} {row.score.home}–{row.score.away} {row.away}</b>
                  <span>{row.league}</span>
                  <em>{row.picks} picks graded</em>
                </article>
              ))}
            </div>
          </section>
        )}

        <p className="disclaimer">Predictions are model-consensus analytics for informational purposes. They are not betting advice, and past agreement does not guarantee future results.</p>
      </main>

      <footer className="status">
        <span className="live"><i /><b>{healthy.length} Sources Live</b></span>
        <div className="mini">{sources.map(([id, source]) => <i key={id} className={source.ok ? '' : 'o'} />)}</div>
        <span className="sep" />
        <span><b>{feed?.independentVoices ?? independentVoiceCount(sources)}</b> independent voices</span>
        <span className="sep" />
        <span><b>{feed?.matchedFixtures ?? '—'}</b> matches tracked</span>
        <span className="sep" />
        <span><b className="gold">{highConsensus}</b> at 80%+ consensus</span>
        <span className="sep" />
        <span>Top edge <b className="ok">{formatEdge(topEdge)}</b></span>
        <span className="r">Last sync {feed ? new Date(feed.fetchedAt).toLocaleTimeString() : '—'}</span>
      </footer>
    </div>
  );
}

function LockCard({ match, rank, gold }: { match: MatchCard; rank: number; gold?: boolean }) {
  const top = match.top;
  const agreement = Math.round((top?.agreement || 0) * 100);
  const offset = 314.16 * (1 - agreement / 100);
  return (
    <article className={gold ? 'lock gold' : 'lock'}>
      <span className="rank">#{rank} LOCK{gold ? ' · TOP VALUE' : ''}</span>
      <div className="lk-main">
        <div className="lk-lg">{match.league} · {new Date(match.kickoff).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
        <div className="lk-teams">{match.home}<small>vs {match.away}</small></div>
        <div className="lk-pick">{match.squadVerdict?.recommended?.label || top?.label}</div>
        {match.dcAlternative && <p className="signal">Safer DC: {match.dcAlternative.label} @ {match.dcAlternative.odds.toFixed(2)}</p>}
        <Badges match={match} />
        <FormDnaLine match={match} />
        {match.pricingEdge?.note && <p className="signal">{match.pricingEdge.note}</p>}
      </div>
      <div className="gauge">
        <svg width="118" height="118"><circle cx="59" cy="59" r="50" stroke={gold ? '#3A3214' : '#173023'} strokeWidth="10" fill="none" /><circle cx="59" cy="59" r="50" stroke={gold ? '#FACC15' : '#22C55E'} strokeWidth="10" fill="none" strokeLinecap="round" strokeDasharray="314.16" strokeDashoffset={offset} /></svg>
        <div className="t"><b>{agreement}%</b><span>Agree</span></div>
      </div>
      <div className="lk-foot">
        <div className="oddbox"><span>SportyBet</span><b>{top?.sportyOdds ? top.sportyOdds.toFixed(2) : '—'}</b></div>
        <div className="oddbox"><span>Models</span><b>{top ? `${top.agreeing}/${top.sources}` : '—'}</b></div>
        <span className="edge">{formatEdge(top?.valueEdge)} edge</span>
      </div>
    </article>
  );
}

function FeedCard({ match, market, booked, open, onToggle, onCopy, streakMode }: { match: MatchCard; market: MarketFilter; booked?: BookedFeed | null; open: boolean; onToggle: () => void; onCopy: () => void; streakMode?: boolean }) {
  const focus = streakMode ? streakMarketView(match) : match.trap?.alert && market === 'all' ? match.markets['1x2'] : marketView(match, market);
  const [cardMarket, setCardMarket] = useState<MarketId | null>(null);
  const [showAllMarkets, setShowAllMarkets] = useState(false);
  const detail = cardMarket ? match.markets[cardMarket] : focus;
  const headline = open && cardMarket ? detail : focus;
  const recommended = !cardMarket && market === 'all' ? match.squadVerdict?.recommended : null;
  const recommendedMarket = recommended?.market ? match.markets[recommended.market as MarketId] : null;
  const dots = (recommendedMarket || headline)?.breakdown || [];
  const visiblePills = CARD_MARKETS.filter((row) => match.markets[row.id]?.pick);
  const corePills = visiblePills.filter((row) => ['1x2', 'dc', 'dnb', 'ou15', 'ou25', 'ou35', 'btts'].includes(row.id));
  return (
    <article className="m">
      <button className="card-hit" onClick={onToggle}>
        <div className="mh"><span>{match.league}</span><span>{streakMode ? new Date(match.kickoff).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : new Date(match.kickoff).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
        <div className="mt">{match.home} <em>vs</em> {match.away}</div>
        <Badges match={match} />
        <FormDnaLine match={match} />
        {match.squadVerdict?.detail && <p className="signal squad-detail">{match.squadVerdict.detail}</p>}
        {match.pricingEdge?.flags?.counter && match.pricingEdge.note && <p className="signal counter-note">{match.pricingEdge.note}</p>}
        {match.pricingEdge?.flags?.cupRotation && match.pricingEdge.note && !match.pricingEdge.flags.counter && <p className="signal">{match.pricingEdge.note}</p>}
        <div className="mr">
          <span className={(recommendedMarket || headline)?.market === '1x2' ? 'mp' : 'mp amb'}>{recommended ? `${recommended.label}${recommended.odds ? ` @ ${recommended.odds.toFixed(2)}` : ''}` : headline?.label || 'No pick'}</span>
          <div className="dots">
            {dots.slice(0, 18).map((row) => <i key={row.source} className={row.pick === (recommended?.pick || headline?.pick) ? ((recommendedMarket || headline)?.market === '1x2' ? '' : 'y') : 'n'} />)}
          </div>
          <span className="ag">{((recommendedMarket || headline)?.sources || 0) < 2 ? '—' : `${Math.round(((recommendedMarket || headline)?.agreement || 0) * 100)}%`}</span>
        </div>
        <div className="mf">
          <span>{((recommendedMarket || headline)?.sources || 0) < 2 ? 'SportyBet only' : `${(recommendedMarket || headline)?.agreeing}/${(recommendedMarket || headline)?.sources} models`}</span>
          <span>SportyBet <b>{(recommended?.odds || headline?.sportyOdds) ? Number(recommended?.odds || headline?.sportyOdds).toFixed(2) : '—'}</b></span>
          <span className="e">{((recommendedMarket || headline)?.sources || 0) < 2 ? '—' : formatEdge((recommendedMarket || headline)?.valueEdge)}</span>
          <ChevronDown size={16} className={open ? 'rot' : ''} />
        </div>
      </button>
      {open && (
        <>
          <div className="market-pills">
            {(showAllMarkets ? visiblePills : corePills).map((row) => (
              <button
                key={row.id}
                className={((cardMarket || focus?.market) === row.id) ? 'chip on' : 'chip'}
                onClick={() => setCardMarket(row.id)}
              >
                {row.label} · {match.markets[row.id]?.label}{match.markets[row.id]?.sportyOdds ? ` @ ${match.markets[row.id].sportyOdds?.toFixed(2)}` : ''}
              </button>
            ))}
            {visiblePills.length > corePills.length && (
              <button className="chip" onClick={() => setShowAllMarkets((value) => !value)}>
                {showAllMarkets ? 'Fewer markets' : 'More markets'}
              </button>
            )}
          </div>
          <Breakdown match={match} focus={detail} />
          {match.trap?.alert && <p className="signal">{match.trap.reason}</p>}
          {match.steam?.confirmed && <p className="signal">Steam Confirmed · odds {match.steam.deltaOdds} · implied {formatEdge(match.steam.impliedShift)}</p>}
          {match.chaos?.high && <p className="signal">High chaos · disagreement {Math.round((match.chaos.score || 0) * 100)}%</p>}
          {match.highVig && <p className="signal">High Vig {match.vig1x2Pct?.toFixed(2)}% — 1X2 overround above 9.5%</p>}
          {match.pricingEdge?.note && <p className="signal">{match.pricingEdge.note}</p>}
          {match.betKings && <p className="signal">BetKings double consensus · BetAgree {Math.round((match.top?.agreement || 0) * 100)}% · {match.top?.agreeing}/{match.top?.sources} models</p>}
          {match.dcAlternative && <p className="signal">{match.dcAlternative.reason}: {match.dcAlternative.label} @ {match.dcAlternative.odds.toFixed(2)}</p>}
          {match.squadVerdict?.recommended && <p className="signal">Squad verdict recommends {match.squadVerdict.recommended.label}{match.squadVerdict.recommended.odds ? ` @ ${match.squadVerdict.recommended.odds.toFixed(2)}` : ''}</p>}
          <ShareRow text={matchShareText(match, market, booked)} onCopy={onCopy} copyLabel="Copy Pick" />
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

function pctRate(value?: number | null) {
  return value == null ? '—' : `${Math.round(value * 100)}%`;
}

function BookingBar({ feed, onCopy, variant = 'market', onVariant }: { feed?: BookedFeed | null; onCopy: (text: string, ok: string) => void; variant?: BookVariantId; onVariant?: (variant: BookVariantId) => void }) {
  const [copied, setCopied] = useState(false);
  const active = resolveBookedFeed(feed, onVariant ? variant : 'market');
  if (!active?.code && !feed?.variants) return null;
  const oddsRange = bookedOddsRange(active);
  return (
    <div className="book-bar">
      {onVariant && feed?.variants && (
        <div className="book-variants" role="tablist" aria-label="SportyBet slip grouping">
          {BOOK_VARIANT_PILLS.map((row) => (
            <button
              key={row.id}
              type="button"
              role="tab"
              aria-selected={variant === row.id}
              className={variant === row.id ? 'chip on' : 'chip'}
              onClick={() => onVariant(row.id)}
            >
              {row.label}
            </button>
          ))}
        </div>
      )}
      <div className="book-main">
        <div>
          <span>SportyBet booking code{active?.sortLabel ? ` · ${active.sortLabel}` : ''}</span>
          <b>{active?.code || '—'}</b>
          <em>
            {active?.legCount || 0} legs
            {oddsRange ? ` · odds ${oddsRange}` : ''}
            {active?.combinedOdds != null && active.combinedOdds < 1000 ? ` · combined ${active.combinedOdds.toFixed(2)}` : ''}
          </em>
        </div>
        <div className="book-actions">
          <button
            className="chip on"
            disabled={!active?.code}
            onClick={() => {
              if (!active?.code) return;
              onCopy(active.code, 'Booking code copied');
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            }}
          >
            {copied ? 'Copied!' : 'Copy Code'}
          </button>
          {active?.loadUrl && <a className="chip on" href={active.loadUrl} target="_blank" rel="noreferrer">Load on SportyBet</a>}
        </div>
      </div>
    </div>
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

function ShareRow({ text, onCopy, copyLabel }: { text: string; onCopy: () => void; copyLabel: string }) {
  const encoded = encodeURIComponent(text);
  const [copied, setCopied] = useState(false);
  return (
    <div className="share-row">
      <a className="chip" href={`https://wa.me/?text=${encoded}`} target="_blank" rel="noreferrer">Share to WhatsApp</a>
      <a className="chip" href={`https://t.me/share/url?url=${encodeURIComponent('https://betagree.com')}&text=${encoded}`} target="_blank" rel="noreferrer">Share to Telegram</a>
      <button className="chip" onClick={() => { onCopy(); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }}>{copied ? 'Copied' : copyLabel}</button>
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

function matchShareText(match: MatchCard, market: MarketFilter, booked?: BookedFeed | null) {
  const focus = match.trap?.alert && market === 'all' ? match.markets['1x2'] : marketView(match, market);
  const agree = (focus?.sources || 0) < 2 ? 'Single source' : `${Math.round((focus?.agreement || 0) * 100)}% agree · ${focus?.agreeing}/${focus?.sources} models`;
  return [
    `BetAgree · ${match.home} vs ${match.away}`,
    `${focus?.label || 'No pick'} · ${agree}`,
    `SportyBet ${focus?.sportyOdds ? focus.sportyOdds.toFixed(2) : '—'} · edge ${formatEdge(focus?.valueEdge)}`,
    booked?.code ? `SportyBet code ${booked.code} · ${booked.loadUrl}` : null,
    'https://betagree.com',
  ].filter(Boolean).join('\n');
}

function slipShareText(slip: Slip, booked?: BookedFeed | null) {
  return [
    'BetAgree Smart Acca',
    ...slip.legs.map((leg, index) => `${index + 1}. ${leg.home} vs ${leg.away} — ${leg.label} @ ${leg.odds.toFixed(2)}`),
    `Combined odds: ${slip.combinedOdds?.toFixed(2) ?? '—'}`,
    `Blended win chance: ${slip.blendedWin == null ? '—' : `${Math.round(slip.blendedWin * 1000) / 10}%`}`,
    booked?.code ? `SportyBet code ${booked.code} · ${booked.loadUrl}` : null,
    'https://betagree.com',
  ].filter(Boolean).join('\n');
}

function topModelAgreement(match: MatchCard, focus: MarketConsensus | null | undefined, topModelIds: string[]) {
  if (!focus?.pick || !topModelIds.length) return false;
  const hits = (focus.breakdown || []).filter((row) => topModelIds.includes(row.source) && row.pick === focus.pick);
  return hits.length >= 2;
}

function marketView(match: MatchCard, market: MarketFilter) {
  if (market === 'all') return (match.top?.market && match.markets[match.top.market]) || match.top;
  const ids = FILTER_MARKETS[market] || [market as MarketId];
  return ids
    .map((id) => match.markets[id])
    .filter((row) => row?.pick)
    .sort((a, b) => (b.sources || 0) - (a.sources || 0) || (b.agreement || 0) - (a.agreement || 0))[0] || match.markets[ids[0]];
}

function streakMarketView(match: MatchCard) {
  const pick = match.streakPick;
  if (pick?.market && match.markets[pick.market as MarketId]?.pick) {
    const market = match.markets[pick.market as MarketId];
    if (market.pick === pick.pick) return market;
    return { ...market, pick: pick.pick, label: pick.label || market.label };
  }
  return (match.top?.market && match.markets[match.top.market]) || match.top;
}

function currentFeedId(tab: Tab, market: MarketFilter, valueOnly: boolean, chip: FeedChip) {
  if (tab === 'streaks' || chip === 'streaks') return 'streaks';
  if (chip === 'steam') return 'steam';
  if (tab === 'value' || valueOnly) return 'value';
  if (market === 'all') return tab === 'today' ? 'full' : 'full';
  if (market === 'ht' || market === 'team' || market === 'combos') return `market-${market}`;
  return `market-${market}`;
}

function showBookVariants(tab: Tab, market: MarketFilter, valueOnly: boolean, chip: FeedChip) {
  const feedId = currentFeedId(tab, market, valueOnly, chip);
  return feedId === 'full' || feedId.startsWith('market-');
}

function resolveBookedFeed(feed: BookedFeed | null | undefined, variant: BookVariantId = 'market') {
  if (!feed) return null;
  return feed.variants?.[variant] || feed;
}

function bookedOddsRange(feed?: BookedFeed | null) {
  if (feed?.oddsMin != null && feed?.oddsMax != null) return `${feed.oddsMin.toFixed(2)}–${feed.oddsMax.toFixed(2)}`;
  const odds = (feed?.legs || []).map((leg) => Number(leg.odds)).filter((value) => Number.isFinite(value) && value > 1);
  if (!odds.length) return null;
  return `${Math.min(...odds).toFixed(2)}–${Math.max(...odds).toFixed(2)}`;
}

function bookedSlipFeed(booked: Record<string, BookedFeed> | undefined, slip: Slip) {
  return booked?.[`acca-${slip.profile}`] || null;
}
function pct(value?: number | null) { return value == null ? '—' : `${Math.round(value * 100)}%`; }
function formatEdge(value?: number | null) { return value == null ? '—' : `${value > 0 ? '+' : ''}${Math.round(value * 1000) / 10}%`; }
function localDay(date: Date) { return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`; }
function hasPositiveEdge(market?: MarketConsensus | null) { return Boolean(market && market.sources >= 2 && (market.valueEdge || 0) >= 0.01); }
function emptyFeedMessage(tab: Tab, chip: FeedChip) {
  if (tab === 'skip') return 'No high-chaos matches in the current feed.';
  if (tab === 'streaks' || chip === 'streaks') return 'No BetExplorer streak matches are on the current board.';
  if (chip === 'trap') return 'No Trap Alert matches in the current feed.';
  if (chip === 'steam') return 'No Steam Confirmed matches yet. Odds moves are tracked, and the badge appears only after a meaningful drop in the consensus direction.';
  if (chip === 'squad') return 'No Confirmed XI / Full Strength matches in the current feed.';
  if (chip === 'hide-downgrade') return 'No remaining matches after hiding downgraded picks.';
  return 'No matches fit these filters.';
}
function independentVoiceCount(sources: [string, { sisterGroup?: string | null; ok?: boolean }][]) {
  return new Set(sources.filter(([, source]) => source.ok !== false).map(([id, source]) => source.sisterGroup || id)).size;
}

function BetExPanel({ feed, error, notice, onCopy }: { feed: PricingEdgeFeed | null; error: string; notice: string | null; onCopy: (text: string, ok: string) => void }) {
  const approved = feed?.approved || [];
  const pending = feed?.pending || [];
  const vetoed = feed?.vetoed || [];
  const booking = feed?.link || (feed?.shareCode ? `https://www.sportybet.com/gh/?shareCode=${feed.shareCode}` : '');
  return (
    <section className="sources-panel">
      <div className="sec-h">
        <h2>BetEX <em>Picks</em></h2>
        <span>Pricing Edge v1.1 · vig gate, Stage 2 team-news veto, cup-rotation goals pivot</span>
      </div>
      {error && <div className="error">BetEX Picks feed: {error}</div>}
      {notice && <p className="baseline">{notice}</p>}
      {!feed && !error && <div className="empty">Loading BetEX Picks…</div>}
      {feed && (
        <>
          <div className="pe-banner">
            <div><span>Slip legs</span><b>{feed.slip.nLegs}</b></div>
            <div><span>Combined odds</span><b>{feed.slip.totalOdds != null ? feed.slip.totalOdds.toFixed(2) : '—'}</b></div>
            <div><span>Stage</span><b>{feed.stage.replaceAll('_', ' ')} · {feed.status.replaceAll('_', ' ')}</b></div>
            <div className="pe-book">
              {feed.shareCode && <button className="chip on" onClick={() => onCopy(feed.shareCode || '', 'Share code copied')}>{feed.shareCode}</button>}
              {booking ? <a className="chip on" href={booking} target="_blank" rel="noreferrer">Load on SportyBet</a> : <span className="muted">Share code publishes with the daily booking.</span>}
            </div>
          </div>
          <LegGroup title="Approved" legs={approved} pivots={feed.pivots} />
          <LegGroup title="Pending Team News" legs={pending} />
          <LegGroup title="Vetoed" legs={vetoed} />
        </>
      )}
    </section>
  );
}

function LegGroup({ title, legs, pivots = [] }: { title: string; legs: PricingEdgeLeg[]; pivots?: PricingEdgeFeed['pivots'] }) {
  return (
    <div className="pe-group">
      <div className="sec-h"><h2>{title}</h2><span>{legs.length} {legs.length === 1 ? 'leg' : 'legs'}</span></div>
      {!legs.length && <div className="empty">No {title.toLowerCase()} legs in this BetEX Picks snapshot.</div>}
      <div className="pe-list">
        {legs.map((leg) => {
          const pivot = (leg.rules || []).includes('RULE_CUP_ROTATION_GOALS') || (leg.tags || []).includes('RULE_CUP_ROTATION_GOALS')
            || pivots.some((row) => row.eventId === leg.eventId && row.selection === leg.selection);
          return (
            <article className={pivot ? 'pe-leg pivot' : 'pe-leg'} key={`${leg.eventId}-${leg.selection}-${leg.status}`}>
              <div className="mh"><span>{leg.league || 'Football'} · {leg.kickoffGmt || '—'} GMT</span><span>{leg.tier || leg.status}</span></div>
              <div className="mt">{leg.home} <em>vs</em> {leg.away}</div>
              <div className="pe-pick">
                <b>{leg.selectionLabel}{leg.odds != null ? ` @ ${leg.odds.toFixed(2)}` : ''}</b>
                {pivot && <span className="badge pivot">Cup Rotation → Goals</span>}
              </div>
              <div className="pe-meta">
                <span>SportyBet <b>{leg.odds != null ? leg.odds.toFixed(2) : '—'}</b></span>
                <span>Vig-free fair <b>{leg.fairImpliedProb != null ? `${Math.round(leg.fairImpliedProb * 1000) / 10}%` : '—'}</b></span>
                <span>1X2 vig <b>{leg.vig1x2Pct != null ? `${leg.vig1x2Pct.toFixed(2)}%` : '—'}</b></span>
              </div>
              {!!leg.rules.length && <div className="badges">{leg.rules.map((rule) => <span className="badge confirm" key={rule}>{rule}</span>)}</div>}
              {leg.teamNewsNotes && <p className="signal">Team news: {leg.teamNewsNotes}</p>}
              {!!leg.boosters.length && <p className="signal">Boosters: {leg.boosters.join(' · ')}</p>}
              {!!leg.vetoReasons.length && <p className="signal veto-note">{leg.vetoReasons.join(' · ')}</p>}
              {leg.details[0] && <p className="signal">{leg.details[0]}</p>}
            </article>
          );
        })}
      </div>
    </div>
  );
}

function BetKingsPanel({ matches, notice, missing }: { matches: MatchCard[]; notice: string | null; missing: boolean }) {
  return (
    <section className="sources-panel">
      <div className="sec-h">
        <h2>BetKings <em>/ Double Consensus</em></h2>
        <span>BetEX Picks agrees with BetAgree multi-source consensus · same side, not high-vig, not vetoed</span>
      </div>
      {notice && <p className="baseline">{notice}</p>}
      {missing && <div className="empty">BetEX Picks feed is missing, so BetKings cannot confirm double consensus yet.</div>}
      {!missing && !matches.length && <div className="empty">No BetKings double-consensus matches on the current slate.</div>}
      <div className="pe-list">
        {matches.map((match) => {
          const edge = match.pricingEdge?.confirming;
          return (
            <article className="pe-leg kings" key={match.id}>
              <div className="badges"><span className="badge kings">BetKings</span></div>
              <div className="mh"><span>{match.league}</span><span>{new Date(match.kickoff).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
              <div className="mt">{match.home} <em>vs</em> {match.away}</div>
              <div className="kings-split">
                <div>
                  <span>BetAgree consensus</span>
                  <b>{match.top?.label}</b>
                  <em>{Math.round((match.top?.agreement || 0) * 100)}% · {match.top?.agreeing}/{match.top?.sources} sources</em>
                </div>
                <div>
                  <span>BetEX Picks</span>
                  <b>{edge?.selectionLabel || match.top?.label}{edge?.odds != null ? ` @ ${edge.odds.toFixed(2)}` : ''}</b>
                  <em>{(edge?.rules || []).join(', ') || 'Approved'} · fair {edge?.fairImpliedProb != null ? `${Math.round(edge.fairImpliedProb * 1000) / 10}%` : '—'} · vig {edge?.vig1x2Pct != null ? `${edge.vig1x2Pct.toFixed(2)}%` : match.vig1x2Pct != null ? `${match.vig1x2Pct.toFixed(2)}%` : '—'}</em>
                </div>
              </div>
              <div className="pe-meta">
                <span>SportyBet <b>{(edge?.odds ?? match.top?.sportyOdds) != null ? Number(edge?.odds ?? match.top?.sportyOdds).toFixed(2) : '—'}</b></span>
                <span>Vig-free fair <b>{edge?.fairImpliedProb != null ? `${Math.round(edge.fairImpliedProb * 1000) / 10}%` : '—'}</b></span>
                <span>1X2 vig <b>{(edge?.vig1x2Pct ?? match.vig1x2Pct) != null ? `${Number(edge?.vig1x2Pct ?? match.vig1x2Pct).toFixed(2)}%` : '—'}</b></span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function friendlyError(error?: string | null) {
  if (!error) return 'Unavailable';
  if (/curl_cffi|skipped/i.test(error)) return 'Skipped';
  if (/403|cloudflare|blocked|captcha/i.test(error)) return 'Unavailable (blocked)';
  if (/timeout|timed out/i.test(error)) return 'Unavailable (timed out)';
  return 'Unavailable';
}

createRoot(document.getElementById('root')!).render(<App />);
