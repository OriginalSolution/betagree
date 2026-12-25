import type { MarketConsensus, MatchCard } from '../types';

export default function DnaBreakdown({
  match,
  market,
}: {
  match: MatchCard;
  market?: MarketConsensus | null;
}) {
  const decision = match.dnaDecision;
  const benchmark = market?.leagueGoalBenchmark || match.leagueGoalBenchmark;
  const exception = market?.oddsException || match.oddsException || match.top?.oddsException;
  const reasons = [
    ...(decision?.reasons || []),
    ...(market?.dna?.reasons || []),
  ].filter((row, index, all) => row && all.indexOf(row) === index).slice(0, 8);
  if (!decision && !benchmark && !exception && !reasons.length) return null;
  return (
    <div className="dna-breakdown">
      {decision && (
        <p className="signal">
          Form {decision.form} · {decision.fts}
          {decision.xg?.available
            ? ` · xG ${fmt(decision.xg.home)}–${fmt(decision.xg.away)}`
            : ' · xG unavailable'}
        </p>
      )}
      {benchmark && (
        <p className="signal">
          League {benchmark.league}: match {benchmark.xgAvailable ? 'xG' : 'goals'} {fmt(benchmark.matchXg ?? benchmark.matchGoals)} vs avg {fmt(benchmark.leagueAvgXg ?? benchmark.leagueAvgGoals)}
          {' · '}FTS {pct(benchmark.matchFts)} vs {pct(benchmark.leagueAvgFts)}
          {' · '}form {fmt(benchmark.matchForm)} vs {fmt(benchmark.leagueAvgForm)}
          {benchmark.note ? ` · ${benchmark.note}` : ''}
        </p>
      )}
      {decision?.steppedDownFrom && (
        <p className="signal">
          Consensus stepped down from {decision.steppedDownFrom.label || decision.steppedDownFrom.pick} @ {fmt(decision.steppedDownFrom.odds)} to stay within 1.42 and Form/xG/FTS DNA.
        </p>
      )}
      {exception?.isException && (
        <div className="why-odds">
          <span className="badge exception">&gt;1.42 Exception</span>
          <strong>{exception.headline}</strong>
          <ul>
            {exception.reasons.map((reason) => <li key={reason}>{reason}</li>)}
          </ul>
        </div>
      )}
      {!!reasons.length && !exception?.isException && (
        <ul className="dna-reasons">
          {reasons.map((reason) => <li key={reason}>{reason}</li>)}
        </ul>
      )}
    </div>
  );
}

function fmt(value?: number | null) {
  return value == null || !Number.isFinite(Number(value)) ? '—' : Number(value).toFixed(2);
}

function pct(rate?: number | null) {
  return rate == null || !Number.isFinite(Number(rate)) ? '—' : `${Math.round(Number(rate) * 100)}%`;
}
