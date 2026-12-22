import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ChevronDown,
  Clock3,
  Filter,
  LayoutGrid,
  Search,
  Table2,
} from 'lucide-react';
import type { ConsensusFeed, MarketConsensus, MarketId, MatchCard } from './types';
import './styles.css';

type SortKey = 'agreement' | 'value' | 'kickoff';
type MarketFilter = 'all' | MarketId;
type DateFilter = 'today' | 'tomorrow' | 'all';
type ViewMode = 'cards' | 'table';
type Tab = 'dashboard' | 'sources';

const MARKET_FILTERS: { id: MarketFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: '1x2', label: '1X2' },
  { id: 'ou25', label: 'O/U 2.5' },
  { id: 'btts', label: 'BTTS' },
];

function App() {
  const [feed, setFeed] = useState<ConsensusFeed | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [view, setView] = useState<ViewMode>('cards');
  const [query, setQuery] = useState('');
  const [sourceQuery, setSourceQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('agreement');
  const [market, setMarket] = useState<MarketFilter>('all');
  const [minAgreement, setMinAgreement] = useState(0);
  const [valueOnly, setValueOnly] = useState(false);
  const [date, setDate] = useState<DateFilter>('all');
  const [league, setLeague] = useState('all');
  const [visibleCount, setVisibleCount] = useState(40);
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

  useEffect(() => {
    setView(window.innerWidth >= 980 ? 'table' : 'cards');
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
      if (sort === 'kickoff') return a.kickoff.localeCompare(b.kickoff);
      if (sort === 'value') return (right?.valueEdge || -99) - (left?.valueEdge || -99);
      const leftMulti = (left?.sources || 0) >= 2 ? 1 : 0;
      const rightMulti = (right?.sources || 0) >= 2 ? 1 : 0;
      return rightMulti - leftMulti || (right?.agreement || 0) - (left?.agreement || 0) || (right?.sources || 0) - (left?.sources || 0);
    });
  }, [feed, query, league, date, market, minAgreement, valueOnly, sort]);

  useEffect(() => { setVisibleCount(40); }, [query, league, date, market, minAgreement, valueOnly, sort, view]);

  const sources = useMemo(() => Object.entries(feed?.sources || {}), [feed]);
  const healthy = sources.filter(([, source]) => source.ok);
  const todayMatches = useMemo(() => {
    const today = localDay(new Date());
    return (feed?.matches || []).filter((match) => localDay(new Date(match.kickoff)) === today);
  }, [feed]);
  const topConsensus = useMemo(
    () =>
      [...todayMatches]
        .filter((match) => (match.top?.sources || 0) >= 2)
        .sort((a, b) => (b.top?.agreement || 0) - (a.top?.agreement || 0) || (b.top?.sources || 0) - (a.top?.sources || 0))
        .slice(0, 5),
    [todayMatches],
  );
  const bestEdges = useMemo(
    () =>
      [...todayMatches]
        .filter((match) => hasPositiveEdge(match.top))
        .sort((a, b) => (b.top?.valueEdge || 0) - (a.top?.valueEdge || 0))
        .slice(0, 5),
    [todayMatches],
  );
  const highConsensus = feed?.highConsensusPicks ?? (feed?.matches || []).filter((match) => (match.top?.sources || 0) >= 2 && (match.top?.agreement || 0) >= 0.8).length;
  const topEdge = feed?.topValueEdge ?? Math.max(0, ...(feed?.matches || []).map((match) => (match.top?.sources || 0) >= 2 ? match.top?.valueEdge || 0 : 0));
  const filteredSources = sources.filter(([, source]) =>
    `${source.name} ${source.category || ''}`.toLowerCase().includes(sourceQuery.toLowerCase()),
  );

  return (
    <div className="app">
      <header>
        <div className="brand">
          <span>B</span>
          <div>
            BetAgree
            <small>Football consensus dashboard</small>
          </div>
        </div>
        <nav className="tabs">
          <button className={tab === 'dashboard' ? 'active' : ''} onClick={() => setTab('dashboard')}>Dashboard</button>
          <button className={tab === 'sources' ? 'active' : ''} onClick={() => setTab('sources')}>Sources & Coverage</button>
        </nav>
      </header>

      <main>
        <section className="kpis">
          <Kpi label="Active Sources" value={feed ? `${healthy.length}/${sources.length}` : '—'} />
          <Kpi label="Matches Tracked" value={feed?.matchedFixtures ?? '—'} />
          <Kpi label="High-Consensus Picks" value={feed ? `${highConsensus}` : '—'} hint="80%+" />
          <Kpi label="Top Value Edge" value={feed ? formatEdge(topEdge) : '—'} />
          <Kpi label="Last Updated" value={feed ? new Date(feed.fetchedAt).toLocaleString() : '—'} />
        </section>

        {loading && <div className="empty"><Clock3 /> Loading consensus feed…</div>}
        {error && <div className="error">Consensus feed: {error}</div>}

        {tab === 'dashboard' && feed && (
          <>
            <section className="widgets">
              <Widget title="Top consensus picks today" empty="No multi-source consensus picks today.">
                {topConsensus.map((match) => <WidgetRow key={match.id} match={match} mode="agreement" />)}
              </Widget>
              <Widget title="Best value edges today" empty="No positive value edges today.">
                {bestEdges.map((match) => <WidgetRow key={match.id} match={match} mode="value" />)}
              </Widget>
            </section>

            <div className="toolbar">
              <div className="search">
                <Search size={18} />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search teams or leagues" />
              </div>
              <div className="view-toggle">
                <button className={view === 'cards' ? 'on' : ''} onClick={() => setView('cards')}><LayoutGrid size={15} /> Cards</button>
                <button className={view === 'table' ? 'on' : ''} onClick={() => setView('table')}><Table2 size={15} /> Table</button>
              </div>
            </div>

            <section className="filters">
              <label>Sort
                <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
                  <option value="agreement">Highest agreement</option>
                  <option value="value">Best value edge</option>
                  <option value="kickoff">Kickoff time</option>
                </select>
              </label>
              <label>Market
                <select value={market} onChange={(event) => setMarket(event.target.value as MarketFilter)}>
                  {MARKET_FILTERS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
              <label>Agreement
                <select value={minAgreement} onChange={(event) => setMinAgreement(Number(event.target.value))}>
                  <option value={0}>All</option>
                  <option value={65}>65%+</option>
                  <option value={80}>80%+</option>
                </select>
              </label>
              <label>Date
                <select value={date} onChange={(event) => setDate(event.target.value as DateFilter)}>
                  <option value="all">All upcoming</option>
                  <option value="today">Today</option>
                  <option value="tomorrow">Tomorrow</option>
                </select>
              </label>
              <label>League
                <select value={league} onChange={(event) => setLeague(event.target.value)}>
                  {leagues.map((name) => <option key={name} value={name}>{name === 'all' ? 'All leagues' : name}</option>)}
                </select>
              </label>
              <button className={valueOnly ? 'toggle on' : 'toggle'} onClick={() => setValueOnly((value) => !value)}>
                <Filter size={14} /> Value edge only
              </button>
            </section>

            <p className="count">{visible.length} matches</p>
            {!visible.length && <div className="empty">No matches fit these filters.</div>}

            {view === 'cards' ? (
              <div className="cards">
                {visible.slice(0, visibleCount).map((match) => (
                  <FixtureCard key={match.id} match={match} market={market} open={expanded === match.id} onToggle={() => setExpanded(expanded === match.id ? null : match.id)} />
                ))}
              </div>
            ) : (
              <>
                <div className="table-wrap desktop-only">
                  <table>
                    <thead>
                      <tr>
                        <th>Kickoff</th>
                        <th>Match</th>
                        <th>Pick</th>
                        <th>Agreement</th>
                        <th>Blended</th>
                        <th>SportyBet</th>
                        <th>Edge</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.slice(0, visibleCount).map((match) => (
                        <TableRow key={match.id} match={match} market={market} open={expanded === match.id} onToggle={() => setExpanded(expanded === match.id ? null : match.id)} />
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="cards mobile-only">
                  {visible.slice(0, visibleCount).map((match) => (
                    <FixtureCard key={match.id} match={match} market={market} open={expanded === match.id} onToggle={() => setExpanded(expanded === match.id ? null : match.id)} />
                  ))}
                </div>
              </>
            )}

            {visible.length > visibleCount && (
              <button className="more" onClick={() => setVisibleCount((count) => count + 40)}>Show more matches</button>
            )}
          </>
        )}

        {tab === 'sources' && feed && (
          <section className="sources-panel">
            <div className="sources-head">
              <div>
                <h2>Sources & Coverage</h2>
                <p>Every registered adapter, including sources that were skipped on this refresh. The registry is built to scale to dozens or 100+ sources.</p>
              </div>
              <div className="search">
                <Search size={18} />
                <input value={sourceQuery} onChange={(event) => setSourceQuery(event.target.value)} placeholder="Filter sources" />
              </div>
            </div>
            <div className="source-cards mobile-only">
              {filteredSources.map(([id, source]) => (
                <article key={id} className="source-card">
                  <div>
                    <b>{source.name}</b>
                    <span className="chip">{source.category || 'statistical model'}</span>
                  </div>
                  <dl>
                    <div><dt>Status</dt><dd className={source.ok ? 'ok' : 'bad'}>{source.ok ? 'Live' : friendlyError(source.error)}</dd></div>
                    <div><dt>Fixtures</dt><dd>{source.ok ? source.count : '—'}</dd></div>
                    <div><dt>Weight</dt><dd>{(source.weight ?? 1).toFixed(2)}</dd></div>
                    <div><dt>Latency</dt><dd>{source.ms} ms</dd></div>
                  </dl>
                </article>
              ))}
            </div>
            <div className="table-wrap desktop-only">
              <table>
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Fixtures</th>
                    <th>Weight</th>
                    <th>Latency</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSources.map(([id, source]) => (
                    <tr key={id}>
                      <td><b>{source.name}</b></td>
                      <td><span className="chip">{source.category || 'statistical model'}</span></td>
                      <td className={source.ok ? 'ok' : 'bad'}>{source.ok ? 'Live' : friendlyError(source.error)}</td>
                      <td>{source.ok ? source.count : '—'}</td>
                      <td>{(source.weight ?? 1).toFixed(2)}</td>
                      <td>{source.ms} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!filteredSources.length && <div className="empty">No sources match that filter.</div>}
          </section>
        )}

        <p className="disclaimer">
          Predictions are model-consensus analytics for informational purposes. They are not betting advice, and past agreement does not guarantee future results.
        </p>
      </main>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="kpi">
      <small>{label}{hint ? ` · ${hint}` : ''}</small>
      <strong>{value}</strong>
    </div>
  );
}

function Widget({ title, empty, children }: { title: string; empty: string; children: React.ReactNode }) {
  const items = React.Children.toArray(children);
  return (
    <article className="widget">
      <h2>{title}</h2>
      {items.length ? items : <p>{empty}</p>}
    </article>
  );
}

function WidgetRow({ match, mode }: { match: MatchCard; mode: 'agreement' | 'value' }) {
  return (
    <div className="widget-row">
      <div>
        <b>{match.home} vs {match.away}</b>
        <small>{match.top?.label} · {new Date(match.kickoff).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
      </div>
      <em>{mode === 'agreement' ? `${Math.round((match.top?.agreement || 0) * 100)}%` : formatEdge(match.top?.valueEdge)}</em>
    </div>
  );
}

function FixtureCard({ match, market, open, onToggle }: { match: MatchCard; market: MarketFilter; open: boolean; onToggle: () => void }) {
  const focus = marketView(match, market);
  const kickoff = new Date(match.kickoff);
  return (
    <article className="card">
      <div className="card-top">
        <span>{match.league}</span>
        <time>{kickoff.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })}</time>
      </div>
      <div className="teams">
        <Team name={match.home} logo={match.homeLogo} form={match.form?.home} />
        <b>VS</b>
        <Team name={match.away} logo={match.awayLogo} form={match.form?.away} align="right" />
      </div>
      {focus?.pick && (
        <div className="pick">
          <div>
            <small>Top consensus</small>
            <strong>{focus.label}</strong>
          </div>
          <em>{agreementLabel(focus)}</em>
        </div>
      )}
      <AgreementMeter market={focus} />
      <div className="metrics">
        <div><small>Blended</small><b>{pct(focus?.blendedPick)}</b></div>
        <div><small>SportyBet</small><b>{focus?.sportyOdds ? focus.sportyOdds.toFixed(2) : '—'}</b></div>
        <div className={hasPositiveEdge(focus) ? 'edge up' : 'edge'}><small>Value edge</small><b>{(focus?.sources || 0) < 2 ? '—' : formatEdge(focus?.valueEdge)}</b></div>
      </div>
      <button className="expand" onClick={onToggle}>Source breakdown <ChevronDown size={16} className={open ? 'rot' : ''} /></button>
      {open && <Breakdown match={match} />}
    </article>
  );
}

function TableRow({ match, market, open, onToggle }: { match: MatchCard; market: MarketFilter; open: boolean; onToggle: () => void }) {
  const focus = marketView(match, market);
  return (
    <>
      <tr className="clickable" onClick={onToggle}>
        <td>{new Date(match.kickoff).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
        <td><b>{match.home}</b> vs {match.away}<small>{match.league}</small></td>
        <td>{focus?.label || '—'}</td>
        <td><AgreementMeter market={focus} compact /></td>
        <td>{pct(focus?.blendedPick)}</td>
        <td>{focus?.sportyOdds ? focus.sportyOdds.toFixed(2) : '—'}</td>
        <td className={hasPositiveEdge(focus) ? 'ok' : ''}>{(focus?.sources || 0) < 2 ? '—' : formatEdge(focus?.valueEdge)}</td>
      </tr>
      {open && <tr className="detail"><td colSpan={7}><Breakdown match={match} /></td></tr>}
    </>
  );
}

function AgreementMeter({ market, compact }: { market?: MarketConsensus | null; compact?: boolean }) {
  const single = (market?.sources || 0) < 2;
  const agreement = market?.sources && !single ? Math.round((market.agreement || 0) * 100) : 0;
  return (
    <div className={compact ? 'meter compact' : 'meter'}>
      <i style={{ width: `${agreement}%` }} />
      <span>{market?.sources ? (compact ? agreementLabel(market) : single ? 'Single source' : `${agreement}% agreement`) : '—'}</span>
    </div>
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

function Team({ name, logo, form, align }: { name: string; logo?: string | null; form?: string | null; align?: 'right' }) {
  return (
    <div className={align === 'right' ? 'team right' : 'team'}>
      {logo ? <img src={logo} alt="" /> : <i>{name.slice(0, 2).toUpperCase()}</i>}
      <div>
        <strong>{name}</strong>
        {form && <small>{form}</small>}
      </div>
    </div>
  );
}

function marketView(match: MatchCard, market: MarketFilter) {
  if (market === 'all') return match.top;
  return match.markets[market];
}

function agreementLabel(market: MarketConsensus) {
  if ((market.sources || 0) < 2) return 'SportyBet only';
  return `${Math.round((market.agreement || 0) * 100)}% · ${market.agreeing}/${market.sources} models`;
}

function pct(value?: number | null) {
  return value == null ? '—' : `${Math.round(value * 100)}%`;
}

function formatEdge(value?: number | null) {
  return value == null ? '—' : `${value > 0 ? '+' : ''}${Math.round(value * 1000) / 10}%`;
}

function localDay(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function hasPositiveEdge(market?: MarketConsensus | null) {
  return Boolean(market && market.sources >= 2 && (market.valueEdge || 0) >= 0.01);
}

function friendlyError(error?: string | null) {
  if (!error) return 'Unavailable';
  if (/curl_cffi|python3 is not available|skipped/i.test(error)) return 'Skipped';
  if (/403|cloudflare|blocked/i.test(error)) return 'Unavailable (blocked)';
  if (/timeout|timed out/i.test(error)) return 'Unavailable (timed out)';
  return 'Unavailable';
}

createRoot(document.getElementById('root')!).render(<App />);
