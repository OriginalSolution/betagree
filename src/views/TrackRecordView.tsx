import { useMemo, useState } from 'react';
import type { TrackRecordFeed, TrackRecordKpis, TrackRecordPick } from '../types';
import { pctRate } from '../lib/format';

type WindowId = 'today' | 'week' | 'allTime';
type OutcomeFilter = 'all' | 'WON' | 'LOST' | 'VOID';

export default function TrackRecordView({
  record,
  loading = false,
  error = '',
  onRetry,
}: {
  record: TrackRecordFeed | null;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
}) {
  const [windowId, setWindowId] = useState<WindowId>('allTime');
  const [outcome, setOutcome] = useState<OutcomeFilter>('all');
  const [market, setMarket] = useState('all');
  const [source, setSource] = useState('betagree');
  const [query, setQuery] = useState('');

  const kpis = record?.kpis?.[windowId] || record?.kpis?.allTime || null;
  const markets = useMemo(() => ['all', ...new Set((record?.settled || []).map((row) => row.market).filter(Boolean))], [record]);
  const sources = useMemo(() => ['all', 'betagree', ...new Set((record?.settled || []).map((row) => row.source).filter((id) => id && id !== 'betagree'))], [record]);
  const rows = useMemo(() => {
    return (record?.settled || []).filter((row) => {
      if (source !== 'all' && row.source !== source) return false;
      if (outcome !== 'all' && row.outcome !== outcome) return false;
      if (market !== 'all' && row.market !== market) return false;
      const haystack = `${row.fixture} ${row.league || ''} ${row.label} ${row.sourceName}`.toLowerCase();
      return !query || haystack.includes(query.toLowerCase());
    });
  }, [record, source, outcome, market, query]);

  if (!record) {
    return (
      <section className="page">
        <div className="sec-h"><h2>Track <em>Record</em></h2></div>
        {error ? (
          <div className="error">
            Track Record: {error}
            {onRetry && <div><button className="chip retry-button" type="button" onClick={onRetry}>Retry Track Record</button></div>}
          </div>
        ) : (
          <div className="empty">{loading ? 'Track Record is loading verified settled picks…' : 'Track Record is waiting for verified settled picks…'}</div>
        )}
      </section>
    );
  }

  return (
    <section className="page">
      <div className="sec-h">
        <h2>Track <em>Record</em></h2>
        <span>{record.kpis.settledConsensus} settled · {record.kpis.pendingConsensus} pending consensus · {record.settledCount} graded rows</span>
      </div>
      <p className="count-line">
        Live ESPN scores verified {record.scoreboard?.finished || 0} finished fixtures
        {record.updatedAt ? ` · updated ${new Date(record.updatedAt).toLocaleString('en-GB')}` : ''}.
        Pending {record.pendingCount} · Settled {record.settledCount}.
      </p>
      <div className="chips">
        {([['today', 'Today'], ['week', '7-day'], ['allTime', 'All-time']] as const).map(([id, label]) => (
          <button key={id} type="button" className={windowId === id ? 'chip on' : 'chip'} onClick={() => setWindowId(id)}>{label}</button>
        ))}
      </div>
      <KpiStrip kpis={kpis} pending={record.kpis.pendingConsensus} />

      <div className="sec-h"><h2>Source <em>Accuracy</em></h2><span>Auto-weights apply after 15 graded picks, with shrinkage</span></div>
      <div className="leaderboard">
        {(record.sources || []).filter((row) => row.graded > 0).slice(0, 24).map((row, index) => (
          <article key={row.id} className="leader-row">
            <b>#{index + 1} {row.name}</b>
            <span>{row.graded} graded · {pctRate(row.hitRate)} hit · ROI {formatRoi(row.roi)}</span>
            <em className="weight-badge">{row.weightBadge} · {(row.weight || 1).toFixed(2)}</em>
          </article>
        ))}
        {!(record.sources || []).some((row) => row.graded > 0) && <div className="empty">Source grades appear after finished fixtures settle.</div>}
      </div>

      <div className="sec-h"><h2>Market <em>performance</em></h2></div>
      <div className="source-grid">
        {(record.markets || []).map((row) => (
          <article key={row.market} className="source-card">
            <div><b>{row.label}</b><span className="chip">{row.settled} settled</span></div>
            <dl>
              <div><dt>Hit rate</dt><dd>{pctRate(row.hitRate)}</dd></div>
              <div><dt>ROI</dt><dd>{formatRoi(row.roi)}</dd></div>
              <div><dt>Record</dt><dd>{row.won}-{row.lost}-{row.void}</dd></div>
              <div><dt>Streak</dt><dd>{row.streak?.label || '—'}</dd></div>
            </dl>
          </article>
        ))}
      </div>

      <div className="sec-h"><h2>High-Odds <em>Verdicts</em></h2></div>
      <div className="source-stats verdict-stats">
        {(record.verdicts || []).map((row) => (
          <div key={row.verdict}>
            <span>{row.label}</span>
            <b>{pctRate(row.hitRate)}</b>
            <em>{row.settled} settled · ROI {formatRoi(row.roi)}</em>
          </div>
        ))}
      </div>

      <div className="sec-h"><h2>Settled <em>Picks</em></h2><span>{rows.length} shown</span></div>
      <div className="chips">
        <select value={source} onChange={(event) => setSource(event.target.value)} aria-label="Filter source">
          {sources.map((id) => <option key={id} value={id}>{id === 'all' ? 'All sources' : id === 'betagree' ? 'BetAgree Consensus' : id}</option>)}
        </select>
        <select value={market} onChange={(event) => setMarket(event.target.value)} aria-label="Filter market">
          {markets.map((id) => <option key={id} value={id}>{id === 'all' ? 'All markets' : id}</option>)}
        </select>
        {(['all', 'WON', 'LOST', 'VOID'] as const).map((id) => (
          <button key={id} type="button" className={outcome === id ? 'chip on' : 'chip'} onClick={() => setOutcome(id)}>{id === 'all' ? 'All outcomes' : id}</button>
        ))}
      </div>
      <label className="search"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter settled picks" /></label>
      <div className="feed">
        {rows.slice(0, 80).map((row) => <SettledCard key={row.id} row={row} />)}
        {!rows.length && <div className="empty">No settled picks match these filters yet.</div>}
      </div>
    </section>
  );
}

function KpiStrip({ kpis, pending }: { kpis: TrackRecordKpis | null; pending: number }) {
  return (
    <div className="source-stats track-kpis">
      <div><span>Win rate</span><b>{pctRate(kpis?.winRate)}</b></div>
      <div><span>Hit rate</span><b>{pctRate(kpis?.hitRate)}</b></div>
      <div><span>Net ROI</span><b>{formatRoi(kpis?.roi)}</b></div>
      <div><span>Streak</span><b>{kpis?.streak?.label || '—'}</b></div>
      <div><span>Settled</span><b>{kpis?.settled ?? 0}</b></div>
      <div><span>Pending</span><b>{pending}</b></div>
    </div>
  );
}

function SettledCard({ row }: { row: TrackRecordPick }) {
  return (
    <article className="m settled-card">
      <div className="mh"><span>{row.date} · {row.league || 'Football'}</span><span className={`outcome ${row.outcome.toLowerCase()}`}>{row.outcome}</span></div>
      <div className="mt">{row.home} <em>vs</em> {row.away}</div>
      <div className="mr">
        <span className="mp">{row.marketLabel} · {row.label}</span>
        <span className="ag">{row.odds != null ? row.odds.toFixed(2) : '—'}</span>
      </div>
      <div className="mf">
        <span>Final {row.finalScore} · {row.scoreSource}</span>
        <b>{row.sourceName}</b>
      </div>
      {row.verdictLabel && <p className="signal">{row.verdictLabel}{row.investigationHeadline ? ` · ${row.investigationHeadline}` : ''}</p>}
    </article>
  );
}

function formatRoi(value?: number | null) {
  if (value == null) return '—';
  return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(1)}%`;
}
