import { allowsDisplayedPick, isConsensusPick, MAX_ODDS_CAP, preferredCappedMarket } from './standing-rules.mjs';

export const RISK_PROFILES = {
  safe: { id: 'safe', label: 'Ultra-Safe 80%+', minAgreement: 0.8, minSources: 2, requireEdge: false, maxOdds: MAX_ODDS_CAP, minOdds: 1.12 },
  balanced: { id: 'balanced', label: 'Balanced Value', minAgreement: 0.65, minSources: 2, requireEdge: true, maxOdds: MAX_ODDS_CAP, minOdds: 1.2 },
  upside: { id: 'upside', label: 'High Upside', minAgreement: 0.55, minSources: 2, requireEdge: false, maxOdds: MAX_ODDS_CAP, minOdds: 1.12 },
};

export function candidateLegs(matches, profileId = 'balanced') {
  const profile = RISK_PROFILES[profileId] || RISK_PROFILES.balanced;
  return (matches || [])
    .map((match) => legFromMatch(match, profile))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.kickoff.localeCompare(b.kickoff));
}

export function buildSlip(matches, { targetOdds = 2, profile = 'balanced', excludeIds = [] } = {}) {
  const target = Number(targetOdds) > 1 ? Number(targetOdds) : 2;
  const excluded = new Set(excludeIds);
  const pool = candidateLegs(matches, profile).filter((leg) => !excluded.has(leg.matchId));
  const legs = [];
  const usedLeagues = new Set();
  let combined = 1;

  const preferred = [...pool].sort((a, b) => {
    const aNew = usedLeagues.has(a.league) ? 0 : 1;
    const bNew = usedLeagues.has(b.league) ? 0 : 1;
    return bNew - aNew || b.score - a.score;
  });

  for (const leg of preferred) {
    if (combined >= target && legs.length) break;
    if (legs.some((row) => row.matchId === leg.matchId)) continue;
    legs.push(leg);
    usedLeagues.add(leg.league);
    combined *= leg.odds;
  }

  if (combined < target) {
    for (const leg of pool) {
      if (combined >= target) break;
      if (legs.some((row) => row.matchId === leg.matchId)) continue;
      legs.push(leg);
      combined *= leg.odds;
    }
  }

  return summarizeSlip(legs, { targetOdds: target, profile });
}

export function replaceLeg(slip, matches, matchId) {
  const remaining = (slip?.legs || []).filter((leg) => leg.matchId !== matchId);
  const excludeIds = [...remaining.map((leg) => leg.matchId), matchId];
  const pool = candidateLegs(matches, slip?.profile || 'balanced').filter((leg) => !excludeIds.includes(leg.matchId));
  const current = (slip?.legs || []).find((leg) => leg.matchId === matchId);
  const replacement = pool.find((leg) => leg.league !== current?.league) || pool[0] || null;
  const legs = replacement
    ? (slip.legs || []).map((leg) => (leg.matchId === matchId ? replacement : leg))
    : remaining;
  return summarizeSlip(legs, { targetOdds: slip?.targetOdds || 2, profile: slip?.profile || 'balanced' });
}

export function removeLeg(slip, matchId) {
  const legs = (slip?.legs || []).filter((leg) => leg.matchId !== matchId);
  return summarizeSlip(legs, { targetOdds: slip?.targetOdds || 2, profile: slip?.profile || 'balanced' });
}

export function summarizeSlip(legs, { targetOdds = 2, profile = 'balanced' } = {}) {
  const combinedOdds = legs.reduce((product, leg) => product * leg.odds, 1);
  const blendedWin = legs.reduce((product, leg) => product * (leg.blendedPick ?? 0), legs.length ? 1 : 0);
  return {
    profile,
    targetOdds,
    legs,
    combinedOdds: legs.length ? round2(combinedOdds) : null,
    blendedWin: legs.length ? round4(blendedWin) : null,
    hitTarget: legs.length ? combinedOdds + 1e-9 >= targetOdds : false,
  };
}

function legFromMatch(match, profile) {
  const top = preferredCappedMarket(match) || match?.top;
  if (!top?.pick || !isConsensusPick(top) || (top.sources || 0) < profile.minSources) return null;
  if (!allowsDisplayedPick(top)) return null;
  if ((top.agreement || 0) < profile.minAgreement) return null;
  if (profile.requireEdge && !(top.valueEdge >= 0.01)) return null;
  const odds = Number(top.sportyOdds);
  const dcOdds = profile.id === 'safe' ? Number(match.dcAlternative?.odds) : NaN;
  const dcFits = Number.isFinite(dcOdds) && dcOdds >= profile.minOdds && dcOdds <= profile.maxOdds;
  if ((!Number.isFinite(odds) || odds < profile.minOdds || odds > profile.maxOdds) && !dcFits) return null;
  if (match.trap?.alert || match.chaos?.high) return null;
  if (match.highVig || match.excludeFromSlips || match.pricingEdge?.excludeFromSlips) return null;
  if (match.pricingEdge?.flags?.counter || match.pricingEdge?.flags?.vetoed) return null;
  if (match.pricingEdge?.flags?.cupRotation && isFragileSlipPick(match)) return null;
  if (match.squadVerdict?.verdict === 'downgrade' && isFragileSlipPick(match)) return null;
  if (match.squadVerdict?.excludeFromSlips) return null;
  if (match.marketInvestigation?.verdict === 'trap') return null;
  const edgeBoost = Math.max(top.valueEdge || 0, 0);
  const dc = profile.id === 'safe' ? match.dcAlternative : null;
  const useDc = Boolean(dc && Number.isFinite(dc.odds) && dc.odds >= profile.minOdds && dc.odds <= profile.maxOdds);
  return {
    matchId: match.id,
    home: match.home,
    away: match.away,
    league: match.league,
    kickoff: match.kickoff,
    market: useDc ? 'dc' : top.market,
    pick: useDc ? dc.pick : top.pick,
    label: useDc ? dc.label : top.label,
    odds: useDc ? dc.odds : odds,
    agreement: top.agreement,
    sources: top.sources,
    agreeing: top.agreeing,
    blendedPick: useDc && dc.fair != null ? dc.fair : top.blendedPick,
    valueEdge: top.valueEdge,
    oddsException: top.oddsException || null,
    consensus: `${top.agreeing || 0}/${top.sources || 0}`,
    score: (top.agreement || 0) * 100 + (top.sources || 0) + edgeBoost * 40,
    booking: useDc
      ? (match.dcAlternative?.booking || match.markets?.dc?.booking || null)
      : (top.booking || (match.markets?.[top.market]?.pick === top.pick ? match.markets?.[top.market]?.booking : null) || match.top?.booking || null),
  };
}

function isFragileSlipPick(match) {
  const top = match?.top;
  if (!top?.market || !top?.pick) return false;
  if (top.market === '1x2') return true;
  if (top.market === 'ou25' && top.pick === 'under') return true;
  return false;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}
