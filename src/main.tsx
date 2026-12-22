import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChevronDown, Search } from 'lucide-react';
import type { ConsensusFeed, MarketConsensus, MarketId, MatchCard } from './types';
import './styles.css';

type MarketFilter = 'all' | MarketId;
type DateFilter = 'today' | 'tomorrow' | 'all';
type Tab = 'today' | 'tomorrow' | 'value' | 'sources' | 'results';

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
  }, []);

  const leagues = useMemo(() => {
    const names = new Set((feed?.matches || []).map((match) => match.league).filter(Boolean));
    return ['all', ...[...names].sort((a, b) => a.localeCompare(b))];
  }, [feed]);

  const visible = useMemo(() => {
    const now = new Date();
    const today = localDay(now);
    const tomorrow = localDay(new Date(now.getTime() + 86400000));
    const rows = (feed?.matches || []).filter((match) => {
      const haystack = `${match.home} ${match.away} ${match.league}`.toLowerCase();
      if (query && !haystack.includes(query.toLowerCase())) return false;
      if (league !== 'all' && match.league !== league) return false;
      const kickoffDay = localDay(new Date(match.kickoff));
      if (date === 'today' && kickoffDay !== today) return false;
      if (date === 'tomorrow' && kickoffDay !== tomorrow) return false;
      const focus = marketView(match, market);
      if (!focus?.pick) return false;
      if (minAgreement > 0 && ((focus.sources || 0) < 2 || (focus.agreement || 0) * 100 < minAgreement)) return false;
      if (valueOnly && !hasPositiveEdge(focus)) return false;
      return true;
    });
    return rows.sort((a, b) => {
      const left = marketView(a, market);
      const right = marketView(b, market);
      if (valueOnly) return (right?.valueEdge || -99) - (left?.valueEdge || -99);
      const leftMulti = (left?.sources || 0) >= 2 ? 1 : 0;
      const rightMulti = (right?.sources || 0) >= 2 ? 1 : 0;
      return rightMulti - leftMulti || (right?.agreement || 0) - (left?.agreement || 0) || a.kickoff.localeCompare(b.kickoff);
    });
  }, [feed, query, league, date, market, minAgreement, valueOnly]);

  useEffect(() => { setVisibleCount(24); }, [query, league, date, market, minAgreement, valueOnly, tab]);

  const sources = useMemo(() => Object.entries(feed?.sources || {}), [feed]);
  const healthy = sources.filter(([, source]) => source.ok);
  const locks = useMemo(() => {
    const today = localDay(new Date());
    const pool = (feed?.matches || []).filter((match) => localDay(new Date(match.kickoff)) === today && (match.top?.sources || 0) >= 2 && (match.top?.agreement || 0) >= 0.65);
    const byAgreement = [...pool].sort((a, b) => (b.top?.agreement || 0) - (a.top?.agreement || 0) || (b.top?.sources || 0) - (a.top?.sources || 0));
    const topValue = [...pool].filter((match) => hasPositiveEdge(match.top)).sort((a, b) => (b.top?.valueEdge || 0) - (a.top?.valueEdge || 0))[0];
    const featured = byAgreement.slice(0, 2);
    if (topValue && !featured.some((match) => match.id === topValue.id)) featured.push(topValue);
    else if (byAgreement[2]) featured.push(byAgreement[2]);
    return featured.slice(0, 3);
  }, [feed]);
  const highConsensus = feed?.highConsensusPicks ?? 0;
  const topEdge = Math.max(0, ...(feed?.matches || []).map((match) => ((match.top?.sources || 0) >= 2 && (match.top?.agreement || 0) >= 0.65 ? match.top?.valueEdge || 0 : 0)));
  const filteredSources = sources.filter(([, source]) => `${source.name} ${source.category || ''}`.toLowerCase().includes(sourceQuery.toLowerCase()));

  function openTab(next: Tab) {
    setTab(next);
    if (next === 'today') { setDate('today'); setValueOnly(false); }
    if (next === 'tomorrow') { setDate('tomorrow'); setValueOnly(false); }
    if (next === 'value') { setDate('all'); setValueOnly(true); }
  }

  return (
    <div className="app">
      <header>
        <div className="brand"><div className="logo">B</div><b>Bet<span>Agree</span></b></div>
        <nav>
          <button className={tab === 'today' ? 'on' : ''} onClick={() => openTab('today')}>Today</button>
          <button className={tab === 'tomorrow' ? 'on' : ''} onClick={() => openTab('tomorrow')}>Tomorrow</button>
          <button className={tab === 'value' ? 'on' : ''} onClick={() => openTab('value')}>Value Edge</button>
          <button className={tab === 'sources' ? 'on' : ''} onClick={() => openTab('sources')}>Sources</button>
          <button className={tab === 'results' ? 'on' : ''} onClick={() => openTab('results')}>Results</button>
        </nav>
        <div className="live"><i />{healthy.length} Sources Live</div>
      </header>

      <main>
        {loading && <div className="empty">Loading consensus feed…</div>}
        {error && <div className="error">Consensus feed: {error}</div>}

        {tab !== 'sources' && tab !== 'results' && feed && (
          <>
            {tab === 'today' && (
              <>
                <div className="sec-h">
                  <h2>Top Consensus <em>Locks</em> Today</h2>
                  <span>{new Date(feed.fetchedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · highest model agreement</span>
                </div>
                <section className="spot">
                  {locks.map((match, index) => <LockCard key={match.id} match={match} rank={index + 1} gold={index === 2} />)}
                  {!locks.length && <div className="empty">No multi-source locks in the current feed.</div>}
                </section>
              </>
            )}

            <div className="chips">
              <span className="lbl">Match Feed</span>
              <button className={market === 'all' && !valueOnly && minAgreement === 0 ? 'chip on' : 'chip'} onClick={() => { setMarket('all'); setMinAgreement(0); setValueOnly(false); }}>All</button>
              <button className={market === '1x2' ? 'chip on' : 'chip'} onClick={() => setMarket('1x2')}>1X2</button>
              <button className={market === 'ou25' ? 'chip on' : 'chip'} onClick={() => setMarket('ou25')}>O2.5</button>
              <button className={market === 'btts' ? 'chip on' : 'chip'} onClick={() => setMarket('btts')}>BTTS</button>
              <button className={minAgreement === 80 ? 'chip y on' : 'chip y'} onClick={() => setMinAgreement(minAgreement === 80 ? 0 : 80)}>80%+ Only</button>
              <button className={valueOnly ? 'chip y on' : 'chip y'} onClick={() => setValueOnly((value) => !value)}>Value Edge</button>
              <label className="search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search teams" /></label>
              <select value={league} onChange={(event) => setLeague(event.target.value)}>
                {leagues.map((name) => <option key={name} value={name}>{name === 'all' ? 'All leagues' : name}</option>)}
              </select>
              <span className="legend"><i className="agree" />agrees <i className="dissent" />dissents</span>
            </div>

            <p className="count">{visible.length} matches</p>
            {!visible.length && <div className="empty">No matches fit these filters.</div>}
            <section className="feed">
              {visible.slice(0, visibleCount).map((match) => (
                <FeedCard key={match.id} match={match} market={market} open={expanded === match.id} onToggle={() => setExpanded(expanded === match.id ? null : match.id)} />
              ))}
            </section>
            {visible.length > visibleCount && <button className="more" onClick={() => setVisibleCount((count) => count + 24)}>Show more matches</button>}
          </>
        )}

        {tab === 'sources' && feed && (
          <section className="sources-panel">
            <div className="sec-h"><h2>Sources <em>& Coverage</em></h2><span>{healthy.length} of {sources.length} registered sources contributed</span></div>
            <label className="search"><Search size={15} /><input value={sourceQuery} onChange={(event) => setSourceQuery(event.target.value)} placeholder="Filter sources" /></label>
            <div className="source-grid">
              {filteredSources.map(([id, source]) => (
                <article key={id} className="source-card">
                  <div><b>{source.name}</b><span className="chip">{source.category || 'statistical model'}</span></div>
                  <dl>
                    <div><dt>Status</dt><dd className={source.ok ? 'ok' : 'bad'}>{source.ok ? 'Live' : friendlyError(source.error)}</dd></div>
                    <div><dt>Fixtures</dt><dd>{source.ok ? source.count : '—'}</dd></div>
                    <div><dt>Weight</dt><dd>{(source.weight ?? 1).toFixed(2)}</dd></div>
                    <div><dt>Group</dt><dd>{source.sisterGroup || 'Independent'}</dd></div>
                  </dl>
                </article>
              ))}
            </div>
          </section>
        )}

        {tab === 'results' && (
          <section className="sources-panel">
            <div className="sec-h"><h2>Results</h2></div>
            <div className="empty">This live feed tracks upcoming consensus. Settled results are not published in the current matchday board.</div>
          </section>
        )}

        <p className="disclaimer">Predictions are model-consensus analytics for informational purposes. They are not betting advice, and past agreement does not guarantee future results.</p>
      </main>

      <footer className="status">
        <span className="live"><i /><b>{healthy.length} Sources Live</b></span>
        <div className="mini">{sources.slice(0, 36).map(([id, source]) => <i key={id} className={source.ok ? '' : 'o'} />)}</div>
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
        <div className="lk-pick">{top?.label}</div>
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

function FeedCard({ match, market, open, onToggle }: { match: MatchCard; market: MarketFilter; open: boolean; onToggle: () => void }) {
  const focus = marketView(match, market);
  const dots = focus?.breakdown || [];
  return (
    <article className="m">
      <button className="card-hit" onClick={onToggle}>
        <div className="mh"><span>{match.league}</span><span>{new Date(match.kickoff).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
        <div className="mt">{match.home} <em>vs</em> {match.away}</div>
        <div className="mr">
          <span className={focus?.market === '1x2' ? 'mp' : 'mp amb'}>{focus?.label || 'No pick'}</span>
          <div className="dots">
            {dots.slice(0, 18).map((row) => <i key={row.source} className={row.pick === focus?.pick ? (focus?.market === '1x2' ? '' : 'y') : 'n'} />)}
          </div>
          <span className="ag">{(focus?.sources || 0) < 2 ? '—' : `${Math.round((focus?.agreement || 0) * 100)}%`}</span>
        </div>
        <div className="mf">
          <span>{(focus?.sources || 0) < 2 ? 'SportyBet only' : `${focus?.agreeing}/${focus?.sources} models`}</span>
          <span>SportyBet <b>{focus?.sportyOdds ? focus.sportyOdds.toFixed(2) : '—'}</b></span>
          <span className="e">{(focus?.sources || 0) < 2 ? '—' : formatEdge(focus?.valueEdge)}</span>
          <ChevronDown size={16} className={open ? 'rot' : ''} />
        </div>
      </button>
      {open && <Breakdown match={match} />}
    </article>
  );
}

function Breakdown({ match }: { match: MatchCard }) {
  return (
    <div className="breakdown">
      {(['1x2', 'ou25', 'btts'] as MarketId[]).map((id) => (
        <MarketBlock key={id} title={id === '1x2' ? '1X2' : id === 'ou25' ? 'Over/Under 2.5' : 'BTTS'} market={match.markets[id]} />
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

function marketView(match: MatchCard, market: MarketFilter) {
  if (market === 'all') return match.top;
  return match.markets[market];
}
function pct(value?: number | null) { return value == null ? '—' : `${Math.round(value * 100)}%`; }
function formatEdge(value?: number | null) { return value == null ? '—' : `${value > 0 ? '+' : ''}${Math.round(value * 1000) / 10}%`; }
function localDay(date: Date) { return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`; }
function hasPositiveEdge(market?: MarketConsensus | null) { return Boolean(market && market.sources >= 2 && (market.valueEdge || 0) >= 0.01); }
function friendlyError(error?: string | null) {
  if (!error) return 'Unavailable';
  if (/curl_cffi|skipped/i.test(error)) return 'Skipped';
  if (/403|cloudflare|blocked|captcha/i.test(error)) return 'Unavailable (blocked)';
  if (/timeout|timed out/i.test(error)) return 'Unavailable (timed out)';
  return 'Unavailable';
}

createRoot(document.getElementById('root')!).render(<App />);
