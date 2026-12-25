import { MARKETS, bookingSelection } from './markets.mjs';

export function hydrateConsensusFeed(feed, { detail = null, markets = null, bookedFeeds = null } = {}) {
  if (!feed || !Array.isArray(feed.matches)) return feed;
  const detailMatches = detail?.matches || {};
  const extraMarkets = markets?.matches || {};
  const hydratedMatches = feed.matches.map((match) => hydrateMatch(match, detailMatches[match.id], extraMarkets[match.id], feed.sources));
  return {
    ...feed,
    matches: hydratedMatches,
    bookedFeeds: bookedFeeds ? mergeBookedFeeds(feed.bookedFeeds, hydrateBookedFeeds(bookedFeeds)) : feed.bookedFeeds,
  };
}

export function hydrateBookedFeeds(payload) {
  if (!payload) return payload;
  if (!payload.legs || !payload.feeds) return payload;
  const feeds = {};
  for (const [id, feed] of Object.entries(payload.feeds || {})) {
    const variants = {};
    for (const [variantId, variant] of Object.entries(feed.variants || {})) {
      variants[variantId] = {
        ...variant,
        legs: (variant.legs || []).map((key) => payload.legs[key]).filter(Boolean),
      };
    }
    feeds[id] = {
      ...feed,
      legs: (feed.legs || []).map((key) => payload.legs[key]).filter(Boolean),
      variants: Object.keys(variants).length ? variants : undefined,
    };
  }
  return feeds;
}

function hydrateMatch(match, detail, extraMarkets, sources) {
  const markets = { ...(match.markets || {}) };
  for (const [marketId, market] of Object.entries(extraMarkets || {})) {
    markets[marketId] = { ...(markets[marketId] || {}), ...market, market: marketId };
  }
  for (const [marketId, market] of Object.entries(markets)) {
    markets[marketId] = hydrateMarket(match, marketId, market, detail?.markets?.[marketId], sources);
  }
  const top = match.top?.market && markets[match.top.market]
    ? { ...markets[match.top.market], ...pickTop(match.top) }
    : hydrateMarket(match, match.top?.market, match.top, detail?.markets?.[match.top?.market], sources);
  return {
    ...match,
    markets,
    top,
    teamNews: detail?.teamNews || match.teamNews || null,
  };
}

function hydrateMarket(match, marketId, market, detail, sources) {
  if (!market?.pick && !detail) {
    return { market: marketId, pick: null, sources: 0, breakdown: [] };
  }
  const pick = market?.pick || null;
  const spec = MARKETS[marketId];
  return {
    market: marketId,
    pick,
    label: market?.label || spec?.labels?.[pick] || pick,
    agreement: market?.agreement ?? null,
    agreeing: market?.agreeing ?? 0,
    sources: market?.sources ?? 0,
    blendedPick: market?.blendedPick ?? null,
    sportyOdds: market?.sportyOdds ?? null,
    valueEdge: market?.valueEdge ?? null,
    positiveEdge: Boolean(market?.positiveEdge ?? (market?.valueEdge || 0) > 0),
    booking: market?.booking || detail?.booking || bookingSelection(match, marketId, pick),
    breakdown: hydrateBreakdown(detail?.breakdown || market?.breakdown, sources),
    oddsException: market?.oddsException || null,
    dna: detail?.dna || market?.dna || null,
    leagueGoalBenchmark: detail?.leagueGoalBenchmark || market?.leagueGoalBenchmark || match?.leagueGoalBenchmark || null,
    eligible: market?.eligible,
  };
}

function hydrateBreakdown(rows, sources) {
  return (rows || []).map((row) => ({
    source: row.source,
    name: row.name || sources?.[row.source]?.name || row.source,
    pick: row.pick,
    label: row.label || row.pick,
    probability: row.probability ?? null,
    probs: null,
    predictedScore: row.predictedScore || null,
  }));
}

function mergeBookedFeeds(index, payload) {
  const next = { ...(index || {}) };
  for (const [id, feed] of Object.entries(payload || {})) {
    next[id] = {
      ...(next[id] || {}),
      ...feed,
      variants: {
        ...((next[id] && next[id].variants) || {}),
        ...(feed.variants || {}),
      },
    };
  }
  return next;
}

function pickTop(top) {
  const next = {};
  for (const [key, value] of Object.entries({
    market: top.market,
    pick: top.pick,
    label: top.label,
    agreement: top.agreement,
    agreeing: top.agreeing,
    sources: top.sources,
    blendedPick: top.blendedPick,
    sportyOdds: top.sportyOdds,
    valueEdge: top.valueEdge,
    booking: top.booking,
    oddsException: top.oddsException,
  })) {
    if (value !== undefined) next[key] = value;
  }
  return next;
}
