import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ConsensusFeed } from '../types';

export default function SourcesView({ feed }: { feed: ConsensusFeed }) {
  const [query, setQuery] = useState('');
  const sources = useMemo(() => Object.entries(feed.sources || {}), [feed]);
  const healthy = sources.filter(([, source]) => source.ok);
  const independent = feed.independentVoices ?? new Set(sources.filter(([, source]) => source.ok !== false).map(([id, source]) => source.sisterGroup || id)).size;
  const registered = feed.registeredSources ?? sources.length;
  const live = feed.liveSources ?? healthy.length;
  const leaderboard = [...sources].sort((a, b) => (b[1].graded || 0) - (a[1].graded || 0) || (b[1].hitRate || -1) - (a[1].hitRate || -1) || Number(b[1].ok) - Number(a[1].ok) || a[1].name.localeCompare(b[1].name));
  const filtered = sources.filter(([, source]) => `${source.name} ${source.category || ''}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <section className="page">
      <div className="sec-h">
        <h2>Sources <em>& Weights</em></h2>
        <span>{registered} registered · {live} live · {independent} independent</span>
      </div>
      <div className="source-stats">
        <div><span>Registered</span><b>{registered}</b></div>
        <div><span>Live</span><b>{live}</b></div>
        <div><span>Independent</span><b>{independent}</b></div>
      </div>
      <div className="leaderboard">
        {leaderboard.map(([id, source], index) => (
          <article key={id} className="leader-row">
            <b>{source.graded ? `#${index + 1} ` : ''}{source.name}</b>
            <span>{source.graded ? `${source.graded} graded · ${Math.round((source.hitRate || 0) * 100)}% hit` : 'Tracking — awaiting finished results'}</span>
            <em className="weight-badge">{source.graded && source.graded >= 15 ? 'Auto' : 'Base'} {(source.weight ?? 1).toFixed(2)}</em>
          </article>
        ))}
      </div>
      <label className="search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter sources" /></label>
      <div className="source-grid">
        {filtered.map(([id, source]) => (
          <article key={id} className="source-card">
            <div><b>{source.name}</b><span className="chip">{source.category || 'statistical model'}</span></div>
            <dl>
              <div><dt>Status</dt><dd className={source.ok ? 'ok' : 'bad'}>{source.ok ? 'Live' : 'Unavailable'}</dd></div>
              <div><dt>Fixtures</dt><dd>{source.ok ? source.count : '—'}</dd></div>
              <div><dt>Weight</dt><dd>{source.graded && source.graded >= 15 ? 'Auto ' : 'Base '}{(source.weight ?? 1).toFixed(2)}</dd></div>
              <div><dt>Record</dt><dd>{source.graded ? `${Math.round((source.hitRate || 0) * 100)}% · ${source.graded}` : 'Tracking'}</dd></div>
            </dl>
          </article>
        ))}
      </div>
    </section>
  );
}
