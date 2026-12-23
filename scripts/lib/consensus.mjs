import { impliedFromOdds, overround, pickFromProbs, round4, vig1x2 } from './odds.mjs';
import { SOURCE_NAMES, sourceWeight } from './weights.mjs';
import { CORE_MARKETS, MARKETS, MARKET_IDS, bookingSelection, oddsKeyFor } from './markets.mjs';
import { isNgPick } from './avoid-ng.mjs';
import { enrichSourceMarkets } from './poisson.mjs';

export function buildMatchConsensus(match, { weights } = {}) {
  const enriched = enrichMatchSources(match);
  const sportyImplied = sportyImpliedProbs(enriched.odds, enriched.implied);
  const markets = {};
  for (const marketId of MARKET_IDS) {
    markets[marketId] = consensusForMarket(enriched, marketId, sportyImplied, weights);
  }
  const top = pickTopMarket(markets);
  return { markets, top, sportyImplied, match: enriched };
}

export function enrichMatchSources(match) {
  const sources = {};
  for (const [sourceId, source] of Object.entries(match.sources || {})) {
    sources[sourceId] = sourceId === 'sportybet' ? source : enrichSourceMarkets(source);
  }
  return { ...match, sources };
}

export function consensusForMarket(match, marketId, sportyImplied, weights) {
  const spec = MARKETS[marketId];
  if (!spec) return emptyMarket(marketId, sportyImplied);
  const contributions = [];
  for (const [sourceId, source] of Object.entries(match.sources || {})) {
    const market = source?.markets?.[marketId];
    if (!market?.pick || !spec.keys.includes(market.pick)) continue;
    const probs = completeProbs(market, spec.keys, spec.overlapping);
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
      derived: Boolean(market.derived),
    });
  }

  if (!contributions.length) {
    return emptyMarket(marketId, sportyImplied);
  }

  const grouped = collapseSisterGroups(contributions, spec.keys, spec.overlapping);
  const votes = Object.fromEntries(spec.keys.map((key) => [key, 0]));
  for (const row of grouped) votes[row.pick] += row.weight;
  const pick = spec.keys.reduce((best, key) => (votes[key] > votes[best] ? key : best), spec.keys[0]);
  const agreeing = grouped.filter((row) => row.pick === pick).length;
  const blended = blendProbs(grouped, spec.keys, spec.overlapping);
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
    booking: bookingSelection(match, marketId, pick),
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
      derived: Boolean(row.derived),
    })),
  };
}

export function collapseSisterGroups(contributions, keys, overlapping = false) {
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
    const probs = blendProbs(members, keys, overlapping);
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

export function blendProbs(contributions, keys, overlapping = false) {
  const totals = Object.fromEntries(keys.map((key) => [key, 0]));
  let weightSum = 0;
  for (const row of contributions) {
    if (!row.probs) continue;
    weightSum += row.weight;
    for (const key of keys) totals[key] += (row.probs[key] || 0) * row.weight;
  }
  if (!weightSum) return null;
  const blended = Object.fromEntries(keys.map((key) => [key, totals[key] / weightSum]));
  if (overlapping) return blended;
  const sum = keys.reduce((acc, key) => acc + blended[key], 0);
  if (!sum) return null;
  return Object.fromEntries(keys.map((key) => [key, blended[key] / sum]));
}

export function valueEdge(blendedProbability, impliedProbability) {
  if (!Number.isFinite(blendedProbability) || !Number.isFinite(impliedProbability)) return null;
  return blendedProbability - impliedProbability;
}

function completeProbs(market, keys, overlapping = false) {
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
      if (!overlapping) {
        for (const key of keys) cleaned[key] = (cleaned[key] || 0) / sum;
      }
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
  const fair = {
    '1x2': oneXtwo.fair,
    dc: oneXtwo.fairDc,
  };
  for (const marketId of MARKET_IDS) {
    if (fair[marketId]) continue;
    const spec = MARKETS[marketId];
    if (spec.overlapping) continue;
    const prices = Object.fromEntries(spec.keys.map((pick) => [pick, odds?.[spec.odds[pick]]]));
    const vig = overround(prices);
    fair[marketId] = vig.vigPct == null ? null : vig.fair;
  }
  if (!fair.dnb && oneXtwo.fair) {
    const denom = oneXtwo.fair.home + oneXtwo.fair.away;
    fair.dnb = denom
      ? { home: oneXtwo.fair.home / denom, away: oneXtwo.fair.away / denom }
      : null;
  }
  return fair;
}

export function applyFairValueEdges(match) {
  const fair = fairImpliedProbs(match?.odds || {});
  const markets = { ...(match.markets || {}) };
  for (const marketId of MARKET_IDS) {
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
      booking: bookingSelection(match, 'dc', dcPick),
    },
  };
}

export function sharpenMatch(match) {
  return attachDcAlternative(applyFairValueEdges(match));
}

function sportyImpliedProbs(odds, implied) {
  const fair = fairImpliedProbs(odds || {});
  const out = {};
  for (const marketId of MARKET_IDS) {
    out[marketId] = fair[marketId] || implied?.[marketId] || impliedFromOdds(oddsForMarket(odds, marketId));
  }
  return out;
}

function oddsForMarket(odds, marketId) {
  const spec = MARKETS[marketId];
  if (!odds || !spec) return {};
  return Object.fromEntries(spec.keys.map((pick) => [pick, odds[spec.odds[pick]]]));
}

function oddsForPick(odds, marketId, pick) {
  const key = oddsKeyFor(marketId, pick);
  const value = Number(odds?.[key]);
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
    booking: null,
    breakdown: [],
  };
}

function rankMarket(market) {
  const multi = market.sources >= 2 ? 1000 : 0;
  return multi + (market.agreement || 0) * 100 + market.sources + Math.max(market.valueEdge || 0, 0);
}

function pickTopMarket(markets) {
  const ranked = CORE_MARKETS
    .map((marketId) => markets[marketId])
    .filter((market) => market?.pick && market.sources)
    .sort((a, b) => rankMarket(b) - rankMarket(a));
  const preferred = ranked.find((market) => !isNgPick(market));
  if (preferred) return preferred;
  const btts = markets?.btts;
  if (btts?.pick === 'no') {
    return { ...btts, pick: 'yes', label: 'BTTS Yes' };
  }
  return ranked.find((market) => market?.pick !== 'no') || null;
}

export { MARKETS, pickFromProbs, blendSafe };
