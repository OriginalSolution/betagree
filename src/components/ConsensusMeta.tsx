import type { MarketConsensus, MatchCard } from '../types';
import { sitesAgreeLabel } from '../lib/consensusDisplay';

export default function ConsensusMeta({
  match,
  market,
}: {
  match?: MatchCard | null;
  market?: MarketConsensus | { agreeing?: number | null; sources?: number | null; agreement?: number | null; sportyOdds?: number | null; odds?: number | null; oddsException?: MarketConsensus['oddsException'] } | null;
}) {
  const agreeing = market?.agreeing ?? match?.top?.agreeing ?? 0;
  const sources = market?.sources ?? match?.top?.sources ?? 0;
  const exception = market?.oddsException || match?.oddsException || match?.top?.oddsException || null;
  return (
    <div className="consensus-meta">
      <strong className="sites-agree">{sitesAgreeLabel(agreeing, sources)}</strong>
      {sources >= 2 && market?.agreement != null && (
        <span>{Math.round(Number(market.agreement) * 100)}% consensus</span>
      )}
      {exception?.isException && <span className="badge exception">&gt;1.42 Exception</span>}
    </div>
  );
}
