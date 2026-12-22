import { impliedFromOdds, overround, pickFromProbs, round4, vig1x2 } from './odds.mjs';
import { SOURCE_NAMES, sourceWeight } from './weights.mjs';

const MARKETS = {
  '1x2': { keys: ['home', 'draw', 'away'], labels: { home: 'Home win', draw: 'Draw', away: 'Away win' } },
  ou25: { keys: ['over', 'under'], labels: { over: 'Over 2.5', under: 'Under 2.5' } },
  btts: { keys: ['yes', 'no'], labels: { yes: 'BTTS Yes', no: 'BTTS No' } },
};

export function buildMatchConsensus(match, { weights } = {}) {
  const sportyImplied = sportyImpliedProbs(match.odds, match.implied);
  const markets = {};
  for (const marketId of Object.keys(MARKETS)) {
    markets[marketId] = consensusForMarket(match, marketId, sportyImplied, weights);
  }
  const top = pickTopMarket(markets);
  return { markets, top, sportyImplied };
}

export function consensusForMarket(match, marketId, sportyImplied, weights) {
  const spec = MARKETS[marketId];
  const contributions = [];
  for (const [sourceId, source] of Object.entries(match.sources || {})) {
    const market = source?.markets?.[marketId];
    if (!market?.pick || !spec.keys.includes(market.pick)) continue;
    const probs = completeProbs(market, spec.keys);
    contributions.push({
      source: sourceId,
      name: source?.name || SOURCE_NAMES[sourceId] || sourceId,
      category: source?.category || null,
      pick: market.pick,
      probability: probs?.[market.pick] ?? market.probability ?? null,
      probs,
      predictedScore: market.predictedScore || source.predictedScore || null,
      weight: sourceWeight(sourceId, weights),
      sisterGroup: source?.sisterGroup || null,
    });
  }

  if (!contributions.length) {
    return emptyMarket(marketId, sportyImplied);
  }

  const grouped = collapseSisterGroups(contributions, spec.keys);
  const votes = Object.fromEntries(spec.keys.map((key) => [key, 0]));
  for (const row of grouped) votes[row.pick] += row.weight;
  const pick = spec.keys.reduce((best, key) => (votes[key] > votes[best] ? key : best), spec.keys[0]);
  const agreeing = grouped.filter((row) => row.pick === pick).length;
  const blended = blendProbs(grouped, spec.keys);
  const blendedPick = blended?.[pick] ?? null;
  const fairMarket = fairImpliedProbs(match.odds)?.[marketId];
  const impliedPick = fairMarket?.[pick]
    ?? sportyImplied?.[marketId]?.[pick]
    ?? impliedFromOdds(oddsForMarket(match.odds, marketId))?.[pick]
    ?? null;
  const valueEdge = blendedPick != null && impliedPick != null ? blendedPick - impliedPick : null;

  return {
    market: marketId,
    pick,
    label: spec.labels[pick],
    agreement: round4(agreeing / grouped.length),
    agreeing,
    sources: grouped.length,
    sourceVotes: contributions.length,
    blended,
    blendedPick: round4(blendedPick),
    sportyImplied: round4(impliedPick),
    sportyOdds: oddsForPick(match.odds, marketId, pick),
    valueEdge: round4(valueEdge),
    positiveEdge: valueEdge != null && valueEdge >= 0.01,
    breakdown: contributions.map((row) => ({
      source: row.source,
      name: row.name,
      category: row.category || null,
      pick: row.pick,
      label: spec.labels[row.pick],
      probability: round4(row.probability),
      probs: row.probs
        ? Object.fromEntries(Object.entries(row.probs).map(([key, value]) => [key, round4(value)]))
        : null,
      predictedScore: row.predictedScore,
      sisterGroup: row.sisterGroup || null,
    })),
  };
}

export function collapseSisterGroups(contributions, keys) {
  const groups = new Map();
  for (const row of contributions) {
    const key = row.sisterGroup || `source:${row.source}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.entries()].map(([group, members]) => {
    if (members.length === 1) return members[0];
    const votes = Object.fromEntries(keys.map((key) => [key, 0]));
    for (const member of members) votes[member.pick] += member.weight;
    const pick = keys.reduce((best, key) => (votes[key] > votes[best] ? key : best), keys[0]);
    const probs = blendProbs(members, keys);
    return {
      source: group,
      name: members.map((member) => member.name).join(' + '),
      pick,
      probability: probs?.[pick] ?? members[0].probability,
      probs,
      predictedScore: members.find((member) => member.predictedScore)?.predictedScore || null,
      weight: Math.max(...members.map((member) => member.weight)),
      sisterGroup: group,
      members: members.map((member) => member.source),
    };
  });
}

export function blendProbs(contributions, keys) {
  const totals = Object.fromEntries(keys.map((key) => [key, 0]));
  let weightSum = 0;
  for (const row of contributions) {
    if (!row.probs) continue;
    weightSum += row.weight;
    for (const key of keys) totals[key] += (row.probs[key] || 0) * row.weight;
  }
  if (!weightSum) return null;
  const blended = Object.fromEntries(keys.map((key) => [key, totals[key] / weightSum]));
  const sum = keys.reduce((acc, key) => acc + blended[key], 0);
  if (!sum) return null;
  return Object.fromEntries(keys.map((key) => [key, blended[key] / sum]));
}

export function valueEdge(blendedProbability, impliedProbability) {
  if (!Number.isFinite(blendedProbability) || !Number.isFinite(impliedProbability)) return null;
  return blendedProbability - impliedProbability;
}

function completeProbs(market, keys) {
  if (market.probs) {
    const cleaned = {};
    let sum = 0;
    for (const key of keys) {
      const value = Number(market.probs[key]);
      if (Number.isFinite(value) && value >= 0) {
        cleaned[key] = value > 1 ? value / 100 : value;
        sum += cleaned[key];
      }
    }
    if (sum > 0) {
      for (const key of keys) cleaned[key] = (cleaned[key] || 0) / sum;
      return cleaned;
    }
  }
  if (market.pick && Number.isFinite(market.probability)) {
    const p = market.probability > 1 ? market.probability / 100 : market.probability;
    const rest = Math.max(0, 1 - p) / Math.max(1, keys.length - 1);
    return Object.fromEntries(keys.map((key) => [key, key === market.pick ? p : rest]));
  }
  return null;
}

function blendSafe(contributions, keys) {
  return blendProbs(contributions, keys);
}

export function fairImpliedProbs(odds) {
  const oneXtwo = vig1x2(odds || {});
  const ou = overround({ over: odds?.over25, under: odds?.under25 });
  const btts = overround({ yes: odds?.bttsYes, no: odds?.bttsNo });
  return {
    '1x2': oneXtwo.fair,
    ou25: ou.vigPct == null ? null : { over: ou.fair.over, under: ou.fair.under },
    btts: btts.vigPct == null ? null : { yes: btts.fair.yes, no: btts.fair.no },
  };
}

export function applyFairValueEdges(match) {
  const fair = fairImpliedProbs(match?.odds || {});
  const markets = { ...(match.markets || {}) };
  for (const marketId of Object.keys(MARKETS)) {
    const market = markets[marketId];
    if (!market?.pick) continue;
    const impliedPick = fair?.[marketId]?.[market.pick];
    if (impliedPick == null || market.blendedPick == null) continue;
    const edge = market.blendedPick - impliedPick;
    markets[marketId] = {
      ...market,
      sportyImplied: round4(impliedPick),
      valueEdge: round4(edge),
      positiveEdge: edge >= 0.01,
    };
  }
  const top = match.top?.market && markets[match.top.market] ? markets[match.top.market] : match.top;
  return { ...match, markets, top, fairImplied: fair };
}

export function attachDcAlternative(match) {
  const top = match?.top;
  if (top?.market !== '1x2' || (top.pick !== 'home' && top.pick !== 'away')) {
    return { ...match, dcAlternative: null };
  }
  const fair = match.fair1x2 || vig1x2(match.odds || {}).fair;
  const blendedDraw = match.markets?.['1x2']?.blended?.draw ?? 0;
  const drawRisk = (fair?.draw || 0) >= 0.27 || blendedDraw >= 0.27;
  const moderate = (top.agreement || 0) < 0.85 || (top.blendedPick || 0) < 0.58;
  if (!drawRisk && !moderate) return { ...match, dcAlternative: null };
  const dcPick = top.pick === 'home' ? 'dc1x' : 'dcX2';
  const odds = Number(match.odds?.[dcPick]);
  if (!Number.isFinite(odds) || odds < 1.12 || odds > 1.65) return { ...match, dcAlternative: null };
  const fairCover = top.pick === 'home'
    ? (fair ? fair.home + fair.draw : null)
    : (fair ? fair.away + fair.draw : null);
  const label = top.pick === 'home' ? `${match.home} 1X` : `${match.away} X2`;
  return {
    ...match,
    dcAlternative: {
      market: 'dc',
      pick: dcPick,
      selection: top.pick === 'home' ? '1X' : 'X2',
      label,
      odds,
      fair: fairCover != null ? round4(fairCover) : null,
      reason: drawRisk
        ? 'Draw risk is elevated, so Double Chance is the safer consensus cover'
        : 'Consensus 1X2 confidence is moderate, so Double Chance is the safer cover',
    },
  };
}

export function sharpenMatch(match) {
  return attachDcAlternative(applyFairValueEdges(match));
}

function sportyImpliedProbs(odds, implied) {
  const fair = fairImpliedProbs(odds || {});
  return {
    '1x2': fair['1x2'] || implied?.['1x2'] || impliedFromOdds({ home: odds?.homeWin, draw: odds?.draw, away: odds?.awayWin }),
    ou25: fair.ou25 || implied?.ou25 || impliedFromOdds({ over: odds?.over25, under: odds?.under25 }),
    btts: fair.btts || implied?.btts || impliedFromOdds({ yes: odds?.bttsYes, no: odds?.bttsNo }),
  };
}

function oddsForMarket(odds, marketId) {
  if (!odds) return {};
  if (marketId === '1x2') return { home: odds.homeWin, draw: odds.draw, away: odds.awayWin };
  if (marketId === 'ou25') return { over: odds.over25, under: odds.under25 };
  return { yes: odds.bttsYes, no: odds.bttsNo };
}

function oddsForPick(odds, marketId, pick) {
  const map = {
    '1x2': { home: odds?.homeWin, draw: odds?.draw, away: odds?.awayWin },
    ou25: { over: odds?.over25, under: odds?.under25 },
    btts: { yes: odds?.bttsYes, no: odds?.bttsNo },
  };
  const value = map[marketId]?.[pick];
  return Number.isFinite(value) ? value : null;
}

function emptyMarket(marketId, sportyImplied) {
  return {
    market: marketId,
    pick: null,
    label: null,
    agreement: null,
    agreeing: 0,
    sources: 0,
    blended: null,
    blendedPick: null,
    sportyImplied: null,
    sportyOdds: null,
    valueEdge: null,
    positiveEdge: false,
    breakdown: [],
    fallbackImplied: sportyImplied?.[marketId] || null,
  };
}

function rankMarket(market) {
  const multi = market.sources >= 2 ? 1000 : 0;
  return multi + (market.agreement || 0) * 100 + market.sources + Math.max(market.valueEdge || 0, 0);
}

function pickTopMarket(markets) {
  const ranked = Object.values(markets)
    .filter((market) => market.pick && market.sources)
    .sort((a, b) => rankMarket(b) - rankMarket(a));
  return ranked[0] || null;
}

export { MARKETS, pickFromProbs, blendSafe };
