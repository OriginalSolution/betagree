import { isNgPick } from './avoid-ng.mjs';
import { allowsDisplayedPick, isConsensusPick, preferredCappedMarket } from './standing-rules.mjs';

export const LOCK_MIN_AGREEMENT = 0.65;
export const LOCK_MIN_SOURCES = 2;
export const LOCK_PREFERRED_SOURCES = 3;

export function isLockCandidate(match, { today, localDay } = {}) {
  const top = preferredCappedMarket(match) || match?.top;
  if (!top?.pick || isNgPick(top) || !isConsensusPick(top) || !allowsDisplayedPick(top)) return false;
  if (today && localDay && localDay(new Date(match.kickoff)) !== today) return false;
  if ((top.sources || 0) < LOCK_MIN_SOURCES) return false;
  if ((top.agreement || 0) < LOCK_MIN_AGREEMENT) return false;
  if (match.trap?.alert || match.chaos?.high) return false;
  if (match.highVig || match.excludeFromLocks || match.pricingEdge?.excludeFromLocks) return false;
  if (match.squadVerdict?.verdict === 'downgrade' || match.squadVerdict?.excludeFromLocks) return false;
  if (match.marketInvestigation?.verdict === 'trap') return false;
  if ((top.valueEdge ?? -1) < 0) return false;
  return true;
}

export function selectTopLocks(matches, { today, localDay, limit = 3 } = {}) {
  const eligible = (matches || []).filter((match) => isLockCandidate(match, { today, localDay }));
  const preferred = eligible.filter((match) => ((preferredCappedMarket(match) || match.top)?.sources || 0) >= LOCK_PREFERRED_SOURCES);
  const pool = preferred.length ? preferred : eligible;
  const byQuality = [...pool].sort((a, b) => (
    ((preferredCappedMarket(b) || b.top)?.valueEdge || 0) - ((preferredCappedMarket(a) || a.top)?.valueEdge || 0)
    || ((preferredCappedMarket(b) || b.top)?.sources || 0) - ((preferredCappedMarket(a) || a.top)?.sources || 0)
    || ((preferredCappedMarket(b) || b.top)?.agreement || 0) - ((preferredCappedMarket(a) || a.top)?.agreement || 0)
  ));
  const featured = [];
  const topValue = [...pool]
    .filter((match) => ((preferredCappedMarket(match) || match.top)?.valueEdge || 0) >= 0.01)
    .sort((a, b) => ((preferredCappedMarket(b) || b.top)?.valueEdge || 0) - ((preferredCappedMarket(a) || a.top)?.valueEdge || 0))[0];
  for (const match of byQuality) {
    if (featured.length >= limit) break;
    featured.push(match);
  }
  if (topValue && !featured.some((match) => match.id === topValue.id)) {
    featured[Math.min(featured.length, limit) - 1] = topValue;
  }
  return featured.slice(0, limit);
}
