import { MARKETS, bookingSelection } from './markets.mjs';
import { buildConsensusTiers } from './consensus-tiers.mjs';
import { hydrateBookedFeeds, hydrateConsensusFeed } from './hydrate-feed.mjs';
import { isSrlMatch } from './srl.mjs';
import { buildAutomationMeta } from './automation.mjs';
import { accraDateKey } from './day-scope.mjs';

export { hydrateBookedFeeds, hydrateConsensusFeed };
import {
  ACCURACY_MAX_BYTES,
  BOOKED_FEEDS_MAX_BYTES,
  CONSENSUS_BOOT_MAX_BYTES,
  CONSENSUS_BOOT_MAX_GZIP_BYTES,
  CONSENSUS_DETAIL_MAX_BYTES,
  CONSENSUS_INSTANT_BOOT_MAX_BYTES,
  CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES,
  CONSENSUS_INSTANT_BOOT_TARGET_BYTES,
  CONSENSUS_INSTANT_BOOT_TARGET_GZIP_BYTES,
  TRACK_RECORD_MAX_BYTES,
  assertPayloadSize,
  byteLength,
  gzipLength,
} from './payload-budget.mjs';

export const PIPELINE_CONSENSUS_PATH = 'data/consensus-pipeline.json';
export const PIPELINE_TRACK_LEDGER_PATH = 'data/track-record-ledger.json';
export const PIPELINE_ACCURACY_PATH = 'data/accuracy-pipeline.json';
export const CORE_BOOT_MARKETS = ['1x2', 'dc', 'dnb', 'ou15', 'ou25', 'ou35', 'btts'];
export const DETAIL_BREAKDOWN_MARKETS = ['1x2', 'dc', 'ou25', 'btts'];
export const TRACK_RECORD_PUBLIC_SETTLED_LIMIT = 400;
export const TRACK_RECORD_PUBLIC_PENDING_LIMIT = 120;
export const TRACK_RECORD_SETTLED_ID_LIMIT = 25000;
export const UPCOMING_GRACE_MS = 3 * 60 * 60 * 1000;
export const INSTANT_BOOT_MATCH_MIN = 80;
export const INSTANT_BOOT_MATCH_MAX = 120;

const KEEP_ODDS_KEYS = [
  'homeWin', 'draw', 'awayWin', 'dc1x', 'dc12', 'dcX2', 'dnbHome', 'dnbAway',
  'over15', 'under15', 'over25', 'under25', 'over35', 'under35', 'bttsYes', 'bttsNo',
];

export function pruneUpcomingMatches(matches, { now = Date.now(), graceMs = UPCOMING_GRACE_MS } = {}) {
  return (matches || []).filter((match) => {
    if (!match || isSrlMatch(match)) return false;
    const kickoff = Date.parse(match.kickoff || '');
    if (!Number.isFinite(kickoff)) return true;
    return kickoff >= now - graceMs;
  });
}

export function slimConsensusFeed(feed, { now = Date.now() } = {}) {
  const matches = pruneUpcomingMatches(feed?.matches || [], { now }).map(slimBootMatch);
  const bookedFeeds = slimBookedFeedIndex(feed?.bookedFeeds);
  const slim = {
    product: feed?.product || 'betagree',
    title: feed?.title,
    fetchedAt: feed?.fetchedAt || null,
    anchor: feed?.anchor || null,
    sources: slimSources(feed?.sources),
    topModelIds: feed?.topModelIds || [],
    registeredSources: feed?.registeredSources ?? Object.keys(feed?.sources || {}).length,
    liveSources: feed?.liveSources ?? null,
    independentVoices: feed?.independentVoices ?? null,
    registeredVoices: feed?.registeredVoices ?? null,
    matchedFixtures: matches.length,
    oddsCoverage: feed?.oddsCoverage || null,
    multiSourceMatches: feed?.multiSourceMatches ?? null,
    highConsensusPicks: feed?.highConsensusPicks ?? null,
    trapAlerts: feed?.trapAlerts ?? null,
    chaosMatches: feed?.chaosMatches ?? null,
    steamConfirmed: feed?.steamConfirmed ?? null,
    topValueEdge: feed?.topValueEdge ?? null,
    squadVerdicts: feed?.squadVerdicts || null,
    highOddsIntel: feed?.highOddsIntel || null,
    streakStats: feed?.streakStats || null,
    streakBoard: (feed?.streakBoard || []).filter((row) => !isSrlMatch(row)).map(slimStreakCard),
    betexBoard: feed?.betexBoard || [],
    betKingBoard: feed?.betKingBoard || [],
    betminesBoards: slimBetminesBoards(feed?.betminesBoards),
    marketCoverage: feed?.marketCoverage || null,
    bookedFeeds,
    matches,
    trackRecord: feed?.trackRecord || null,
    leagueBaselines: feed?.leagueBaselines || null,
    rules: feed?.rules || null,
    automation: feed?.automation || buildAutomationMeta(feed),
    slim: true,
    detailPath: '/data/consensus-detail.json',
    marketsPath: '/data/consensus-markets.json',
    bookedFeedsPath: '/data/booked-feeds.json',
    bootPath: '/data/consensus-boot.json',
  };
  return dropEmpty(slim);
}

export function buildConsensusBootFeed(feed, { now = Date.now() } = {}) {
  const slim = feed?.slim && Array.isArray(feed.matches) ? feed : slimConsensusFeed(feed, { now });
  const ranked = [...pruneUpcomingMatches(slim.matches || [], { now })].sort(compareKeepPriority);
  const maxMatches = Math.min(INSTANT_BOOT_MATCH_MAX, ranked.length);
  const minMatches = Math.min(INSTANT_BOOT_MATCH_MIN, ranked.length);
  let matchCount = maxMatches;
  let includeStreakBoard = true;
  let boot = packInstantBootFeed(slim, ranked, matchCount, { includeStreakBoard });

  while (instantBootOverTarget(boot) && matchCount > minMatches) {
    matchCount -= 1;
    boot = packInstantBootFeed(slim, ranked, matchCount, { includeStreakBoard });
  }
  if (instantBootOverTarget(boot) && includeStreakBoard) {
    includeStreakBoard = false;
    boot = packInstantBootFeed(slim, ranked, matchCount, { includeStreakBoard });
  }
  while (
    (byteLength(boot) > CONSENSUS_INSTANT_BOOT_MAX_BYTES || gzipLength(boot) > CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES)
    && matchCount > Math.min(40, ranked.length)
  ) {
    matchCount -= 1;
    boot = packInstantBootFeed(slim, ranked, matchCount, { includeStreakBoard: false });
  }
  if (byteLength(boot) > CONSENSUS_INSTANT_BOOT_MAX_BYTES || gzipLength(boot) > CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES) {
    boot = packInstantBootFeed(slim, ranked, Math.min(matchCount, ranked.length), {
      includeStreakBoard: false,
      dropOptionalBoards: true,
      tight: true,
    });
  }
  while (
    (byteLength(boot) > CONSENSUS_INSTANT_BOOT_MAX_BYTES || gzipLength(boot) > CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES)
    && matchCount > Math.min(24, ranked.length)
  ) {
    matchCount -= 1;
    boot = packInstantBootFeed(slim, ranked, matchCount, { includeStreakBoard: false, dropOptionalBoards: true, tight: true });
  }

  assertPayloadSize('consensus-boot.json', boot, {
    maxBytes: CONSENSUS_INSTANT_BOOT_MAX_BYTES,
    maxGzipBytes: CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES,
  });
  return boot;
}

function packInstantBootFeed(slim, ranked, matchCount, { includeStreakBoard, dropOptionalBoards = false, tight = false }) {
  const matches = ranked.slice(0, matchCount).map((match) => slimInstantBootMatch(match, { tight }));
  const ids = new Set(matches.map((match) => match.id));
  const boot = {
    product: slim.product || 'betagree',
    title: slim.title,
    fetchedAt: slim.fetchedAt || null,
    anchor: slim.anchor || null,
    sources: slimBootSources(slim.sources),
    topModelIds: slim.topModelIds || [],
    registeredSources: slim.registeredSources ?? Object.keys(slim.sources || {}).length,
    liveSources: slim.liveSources ?? null,
    independentVoices: slim.independentVoices ?? null,
    registeredVoices: slim.registeredVoices ?? null,
    matchedFixtures: slim.matchedFixtures ?? (slim.matches || []).length,
    bootMatchCount: matches.length,
    fullMatchCount: (slim.matches || []).length,
    oddsCoverage: slim.oddsCoverage || null,
    multiSourceMatches: slim.multiSourceMatches ?? null,
    highConsensusPicks: slim.highConsensusPicks ?? null,
    trapAlerts: slim.trapAlerts ?? null,
    chaosMatches: slim.chaosMatches ?? null,
    steamConfirmed: slim.steamConfirmed ?? null,
    squadVerdicts: slim.squadVerdicts || null,
    streakStats: slim.streakStats || null,
    streakBoard: includeStreakBoard
      ? (slim.streakBoard || []).filter((row) => ids.has(row.id) || ids.has(row.matchId)).map(slimStreakCard)
      : [],
    betexBoard: dropOptionalBoards ? [] : (slim.betexBoard || []).filter((row) => ids.has(row.eventId) || ids.has(row.matchId) || ids.has(row.id)),
    betKingBoard: dropOptionalBoards ? [] : (slim.betKingBoard || []).filter((row) => ids.has(row.eventId) || ids.has(row.matchId) || ids.has(row.id)),
    betminesBoards: slimBetminesBoards(slim.betminesBoards, { todayOnly: true, limit: 4, compact: true, includeTabs: true }),
    consensusTiers: slimConsensusTiers(slim.matches || matches),
    marketCoverage: slim.marketCoverage || null,
    bookedFeeds: slimBootBookedFeeds(slim.bookedFeeds, { codesOnly: tight }),
    matches,
    rules: slim.rules || null,
    automation: slim.automation || buildAutomationMeta(slim),
    slim: true,
    boot: true,
    bootPath: '/data/consensus-boot.json',
    fullPath: '/data/consensus.json',
    detailPath: '/data/consensus-detail.json',
    marketsPath: '/data/consensus-markets.json',
    bookedFeedsPath: '/data/booked-feeds.json',
  };
  return dropEmpty(boot);
}

function instantBootOverTarget(boot) {
  return byteLength(boot) > CONSENSUS_INSTANT_BOOT_TARGET_BYTES
    || gzipLength(boot) > CONSENSUS_INSTANT_BOOT_TARGET_GZIP_BYTES;
}

function slimInstantBootMatch(match, { tight = false } = {}) {
  const slim = slimBootMatch(match);
  const markets = {};
  for (const [marketId, market] of Object.entries(slim.markets || {})) {
    markets[marketId] = slimInstantMarket(market);
  }
  slim.markets = markets;
  slim.top = slim.top?.market && markets[slim.top.market]
    ? slimInstantMarket({ ...markets[slim.top.market], ...slim.top, market: slim.top.market })
    : slimInstantMarket(slim.top);
  if (slim.formDna) {
    slim.formDna = {
      available: true,
      cup: Boolean(slim.formDna.cup),
      home: slimInstantFormSide(slim.formDna.home),
      away: slimInstantFormSide(slim.formDna.away),
    };
  }
  if (slim.dnaDecision) {
    slim.dnaDecision = dropEmpty({
      agreeing: slim.dnaDecision.agreeing,
      sources: slim.dnaDecision.sources,
      agreement: slim.dnaDecision.agreement,
      form: slim.dnaDecision.form,
      xg: slim.dnaDecision.xg,
      fts: slim.dnaDecision.fts,
      reasons: (slim.dnaDecision.reasons || []).slice(0, 4),
      aligned: slim.dnaDecision.aligned,
      contradicts: slim.dnaDecision.contradicts,
      score: slim.dnaDecision.score,
      chosenMarket: slim.dnaDecision.chosenMarket,
      chosenPick: slim.dnaDecision.chosenPick,
      steppedDownFrom: slim.dnaDecision.steppedDownFrom || undefined,
    });
  }
  if (slim.leagueGoalBenchmark) {
    slim.leagueGoalBenchmark = dropEmpty({
      league: slim.leagueGoalBenchmark.league,
      sample: slim.leagueGoalBenchmark.sample,
      sufficient: slim.leagueGoalBenchmark.sufficient,
      matchXg: slim.leagueGoalBenchmark.matchXg,
      leagueAvgXg: slim.leagueGoalBenchmark.leagueAvgXg,
      xgAvailable: slim.leagueGoalBenchmark.xgAvailable,
      matchGoals: slim.leagueGoalBenchmark.matchGoals,
      leagueAvgGoals: slim.leagueGoalBenchmark.leagueAvgGoals,
      matchFts: slim.leagueGoalBenchmark.matchFts,
      leagueAvgFts: slim.leagueGoalBenchmark.leagueAvgFts,
      matchForm: slim.leagueGoalBenchmark.matchForm,
      leagueAvgForm: slim.leagueGoalBenchmark.leagueAvgForm,
    });
  }
  if (slim.squadVerdict?.reasons) slim.squadVerdict = { ...slim.squadVerdict, reasons: slim.squadVerdict.reasons.slice(0, 3) };
  delete slim.homeLogo;
  delete slim.awayLogo;
  delete slim.pricingEdge;
  delete slim.vig1x2Pct;
  if (tight) {
    delete slim.formDna;
    delete slim.squadVerdict;
    delete slim.marketInvestigation;
    delete slim.dnaDecision;
    delete slim.leagueGoalBenchmark;
    delete slim.streaks;
  }
  return dropEmpty(slim);
}

function slimInstantMarket(market) {
  if (!market?.pick) return market;
  return dropEmpty({
    market: market.market,
    pick: market.pick,
    label: market.label,
    agreement: market.agreement,
    agreeing: market.agreeing ?? 0,
    sources: market.sources ?? 0,
    blendedPick: market.blendedPick,
    sportyOdds: market.sportyOdds,
    valueEdge: market.valueEdge,
    oddsException: market.oddsException?.isException ? market.oddsException : undefined,
    booking: market.booking || undefined,
  });
}

function slimInstantFormSide(side) {
  if (!side) return null;
  return dropEmpty({
    played: side.played || 0,
    last5: side.last5 || '',
    ppg: side.ppg ?? null,
    gfPg: side.gfPg ?? null,
    gaPg: side.gaPg ?? null,
    ftsRate: side.ftsRate ?? null,
    csRate: side.csRate ?? null,
  });
}

function slimBootSources(sources) {
  const next = {};
  for (const [id, source] of Object.entries(sources || {})) {
    next[id] = dropEmpty({
      name: source.name,
      category: source.category,
      weight: source.weight,
      sisterGroup: source.sisterGroup || undefined,
      ok: Boolean(source.ok),
      count: source.count || 0,
      graded: source.graded || 0,
      hitRate: source.hitRate ?? null,
    });
  }
  return next;
}

function slimBootBookedFeeds(bookedFeeds, { codesOnly = false } = {}) {
  const next = {};
  for (const [id, feed] of Object.entries(bookedFeeds || {})) {
    if (codesOnly && !feed?.code && !feed?.variants) continue;
    next[id] = slimBootBookedFeed(feed);
  }
  return next;
}

function slimBootBookedFeed(feed) {
  if (!feed) return feed;
  const variants = {};
  for (const [id, variant] of Object.entries(feed.variants || {})) {
    variants[id] = slimBootBookedVariant(variant);
  }
  return dropEmpty({
    id: feed.id,
    label: feed.label,
    code: feed.code,
    loadUrl: feed.loadUrl,
    legCount: feed.legCount,
    combinedOdds: feed.combinedOdds,
    oddsMin: feed.oddsMin,
    oddsMax: feed.oddsMax,
    bookedAt: feed.bookedAt,
    dayScope: feed.dayScope || undefined,
    date: feed.date || undefined,
    variants: Object.keys(variants).length ? variants : undefined,
  });
}

function slimBootBookedVariant(variant) {
  return dropEmpty({
    label: variant.label,
    sortLabel: variant.sortLabel,
    code: variant.code,
    loadUrl: variant.loadUrl,
    legCount: variant.legCount,
    combinedOdds: variant.combinedOdds,
    oddsMin: variant.oddsMin,
    oddsMax: variant.oddsMax,
  });
}

export function buildConsensusDetail(feed, { now = Date.now() } = {}) {
  const matches = {};
  for (const match of pruneUpcomingMatches(feed?.matches || [], { now })) {
    const markets = {};
    for (const [marketId, market] of Object.entries(match.markets || {})) {
      if (!market?.pick) continue;
      const keepBreakdown = DETAIL_BREAKDOWN_MARKETS.includes(marketId) || marketId === match.top?.market;
      markets[marketId] = dropEmpty({
        booking: slimBooking(market.booking) || bookingSelection(match, marketId, market.pick),
        breakdown: keepBreakdown ? slimBreakdown(market.breakdown) : undefined,
      });
    }
    matches[match.id] = {
      markets,
      teamNews: slimTeamNews(match.teamNews),
    };
  }
  return {
    fetchedAt: feed?.fetchedAt || null,
    matches,
  };
}

export function buildConsensusMarkets(feed, { now = Date.now() } = {}) {
  const matches = {};
  for (const match of pruneUpcomingMatches(feed?.matches || [], { now })) {
    const markets = {};
    for (const [marketId, market] of Object.entries(match.markets || {})) {
      if (!market?.pick || CORE_BOOT_MARKETS.includes(marketId)) continue;
      markets[marketId] = slimMarket(market, match, marketId);
    }
    if (Object.keys(markets).length) matches[match.id] = markets;
  }
  return {
    fetchedAt: feed?.fetchedAt || null,
    matches,
  };
}

export function slimBookedFeedsPayload(bookedFeeds) {
  const legs = {};
  const feeds = {};
  for (const [id, feed] of Object.entries(bookedFeeds || {})) {
    feeds[id] = packBookedFeed(feed, legs);
  }
  return { legs, feeds };
}

export function slimTrackRecordFeed(record) {
  const settled = [...(record?.settled || [])].sort((a, b) => String(b.kickoff || '').localeCompare(String(a.kickoff || '')));
  const consensus = settled.filter((row) => row.source === 'betagree').map(slimTrackPick);
  const others = settled.filter((row) => row.source !== 'betagree').map(slimTrackPick);
  const publicSettled = [...consensus, ...others].slice(0, TRACK_RECORD_PUBLIC_SETTLED_LIMIT);
  const pending = (record?.pending || [])
    .filter((row) => row.source === 'betagree')
    .slice(0, TRACK_RECORD_PUBLIC_PENDING_LIMIT)
    .map(slimTrackPick);
  const settledIds = [...new Set([
    ...(record?.settledIds || []),
    ...settled.map((row) => row.id).filter(Boolean),
  ])].slice(-TRACK_RECORD_SETTLED_ID_LIMIT);

  return {
    schema: record?.schema || 'betagree.track-record.v1',
    updatedAt: record?.updatedAt || null,
    pendingCount: record?.kpis?.pendingConsensus ?? pending.length,
    settledCount: record?.settledCount ?? settled.length,
    pending,
    settled: publicSettled,
    settledIds,
    slim: true,
    kpis: record?.kpis || null,
    sources: (record?.sources || []).map(slimTrackSource),
    markets: record?.markets || [],
    verdicts: record?.verdicts || [],
    weights: record?.weights || {},
    scoreboard: record?.scoreboard || null,
  };
}

export function slimAccuracyState(accuracy) {
  const pending = (accuracy?.pending || []).slice(-400).map((row) => ({
    id: row.id,
    home: row.home,
    away: row.away,
    kickoff: row.kickoff,
    league: row.league,
    picks: (row.picks || []).map((pick) => ({
      source: pick.source,
      market: pick.market,
      pick: pick.pick,
      probability: pick.probability ?? null,
    })),
  }));
  return {
    updatedAt: accuracy?.updatedAt || null,
    status: accuracy?.status || 'tracking',
    gradedMatches: accuracy?.gradedMatches || 0,
    sources: accuracy?.sources || {},
    pending,
    gradedIds: (accuracy?.gradedIds || []).slice(-2000),
    recent: (accuracy?.recent || []).slice(0, 40),
  };
}

export function compactPublishedFeeds(consensus, {
  now = Date.now(),
  bootMaxBytes = CONSENSUS_BOOT_MAX_BYTES,
  bootMaxGzipBytes = CONSENSUS_BOOT_MAX_GZIP_BYTES,
  detailMaxBytes = CONSENSUS_DETAIL_MAX_BYTES,
  minMatches = 40,
} = {}) {
  let working = {
    ...consensus,
    matches: pruneUpcomingMatches(consensus?.matches || [], { now }),
  };
  let packed = packPublishedFeeds(working, { now });
  let dropped = 0;

  while (publishedOverBudget(packed, { bootMaxBytes, bootMaxGzipBytes, detailMaxBytes }) && working.matches.length > minMatches) {
    const dropCount = Math.max(1, Math.ceil(working.matches.length * 0.08));
    const ranked = [...working.matches].sort(compareKeepPriority);
    const keep = new Set(ranked.slice(0, Math.max(minMatches, working.matches.length - dropCount)).map((match) => match.id));
    const nextMatches = working.matches.filter((match) => keep.has(match.id));
    dropped += working.matches.length - nextMatches.length;
    working = {
      ...working,
      matches: nextMatches,
      matchedFixtures: nextMatches.length,
      streakBoard: (working.streakBoard || []).filter((row) => keep.has(row.id) || keep.has(row.matchId)),
      betexBoard: (working.betexBoard || []).filter((row) => keep.has(row.eventId) || keep.has(row.matchId) || keep.has(row.id)),
      betKingBoard: (working.betKingBoard || []).filter((row) => keep.has(row.eventId) || keep.has(row.matchId) || keep.has(row.id)),
      betminesBoards: working.betminesBoards,
    };
    packed = packPublishedFeeds(working, { now });
  }

  packed.boot.automation = working.automation || buildAutomationMeta(working);
  packed.boot.matchedFixtures = packed.boot.matches.length;
  if (dropped) packed.boot.compacted = { droppedMatches: dropped, remainingMatches: packed.boot.matches.length };
  return { ...packed, consensus: working, dropped };
}

function packPublishedFeeds(consensus, { now }) {
  return {
    boot: slimConsensusFeed(consensus, { now }),
    detail: buildConsensusDetail(consensus, { now }),
    markets: buildConsensusMarkets(consensus, { now }),
    bookedFeeds: compactBookedFeedsPayload(slimBookedFeedsPayload(consensus.bookedFeeds)),
  };
}

function compactBookedFeedsPayload(payload) {
  const next = { legs: { ...(payload?.legs || {}) }, feeds: { ...(payload?.feeds || {}) } };
  const slimLegs = () => {
    for (const [key, leg] of Object.entries(next.legs)) {
      next.legs[key] = dropEmpty({
        matchId: leg.matchId,
        home: leg.home,
        away: leg.away,
        kickoff: leg.kickoff,
        market: leg.market,
        pick: leg.pick,
        odds: leg.odds,
        eventId: leg.eventId,
        marketId: leg.marketId,
        specifier: leg.specifier,
        outcomeId: leg.outcomeId,
        oddsException: leg.oddsException,
      });
    }
  };
  slimLegs();
  const droppable = Object.keys(next.feeds).filter((id) => /-\d{4}-\d{2}-\d{2}/.test(id) || /-(today|week)-\d+$/.test(id));
  while (byteLength(next) > BOOKED_FEEDS_MAX_BYTES && droppable.length) {
    delete next.feeds[droppable.pop()];
  }
  if (byteLength(next) > BOOKED_FEEDS_MAX_BYTES) {
    for (const feed of Object.values(next.feeds)) {
      if (feed?.variants) delete feed.variants;
    }
  }
  return next;
}

function publishedOverBudget(packed, { bootMaxBytes, bootMaxGzipBytes, detailMaxBytes }) {
  return byteLength(packed.boot) > bootMaxBytes
    || gzipLength(packed.boot) > bootMaxGzipBytes
    || byteLength(packed.detail) > detailMaxBytes
    || byteLength(packed.markets) > detailMaxBytes
    || byteLength(packed.bookedFeeds) > BOOKED_FEEDS_MAX_BYTES;
}

function compareKeepPriority(a, b) {
  const kickoffA = Date.parse(a.kickoff || '') || Number.POSITIVE_INFINITY;
  const kickoffB = Date.parse(b.kickoff || '') || Number.POSITIVE_INFINITY;
  return kickoffA - kickoffB
    || (b.sourceCount || 0) - (a.sourceCount || 0)
    || ((b.top?.agreement || 0) - (a.top?.agreement || 0));
}

export function assertSlimPayloads({ consensus, bootFeed, detail, markets, bookedFeeds, trackRecord, accuracy } = {}) {
  if (consensus) {
    assertPayloadSize('consensus.json', consensus, {
      maxBytes: CONSENSUS_BOOT_MAX_BYTES,
      maxGzipBytes: CONSENSUS_BOOT_MAX_GZIP_BYTES,
    });
  }
  if (bootFeed) {
    assertPayloadSize('consensus-boot.json', bootFeed, {
      maxBytes: CONSENSUS_INSTANT_BOOT_MAX_BYTES,
      maxGzipBytes: CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES,
    });
  }
  if (detail) assertPayloadSize('consensus-detail.json', detail, { maxBytes: CONSENSUS_DETAIL_MAX_BYTES });
  if (markets) assertPayloadSize('consensus-markets.json', markets, { maxBytes: CONSENSUS_DETAIL_MAX_BYTES });
  if (bookedFeeds) assertPayloadSize('booked-feeds.json', bookedFeeds, { maxBytes: BOOKED_FEEDS_MAX_BYTES });
  if (trackRecord) assertPayloadSize('track-record.json', trackRecord, { maxBytes: TRACK_RECORD_MAX_BYTES });
  if (accuracy) assertPayloadSize('accuracy.json', accuracy, { maxBytes: ACCURACY_MAX_BYTES });
}

function slimBootMatch(match) {
  const markets = {};
  for (const marketId of CORE_BOOT_MARKETS) {
    const market = match.markets?.[marketId];
    if (market?.pick) markets[marketId] = slimMarket(market, match, marketId);
  }
  if (match.top?.market && match.markets?.[match.top.market]?.pick && !markets[match.top.market]) {
    markets[match.top.market] = slimMarket(match.markets[match.top.market], match, match.top.market);
  }
  const topMarket = match.top?.market && markets[match.top.market] ? markets[match.top.market] : slimMarket(match.top, match, match.top?.market);
  return dropEmpty({
    id: match.id,
    home: match.home,
    away: match.away,
    kickoff: match.kickoff,
    day: match.day || accraDateKey(match.kickoff) || undefined,
    league: match.league,
    homeLogo: match.homeLogo || undefined,
    awayLogo: match.awayLogo || undefined,
    odds: slimOdds(match.odds),
    sourceCount: match.sourceCount || 0,
    markets,
    top: topMarket,
    streaks: match.streaks?.length ? match.streaks : undefined,
    streakScore: match.streakScore || undefined,
    streakPick: match.streakPick || undefined,
    dcAlternative: match.dcAlternative || undefined,
    trap: match.trap?.alert ? match.trap : undefined,
    chaos: match.chaos?.high ? match.chaos : undefined,
    steam: match.steam?.confirmed ? match.steam : undefined,
    vig1x2Pct: match.vig1x2Pct ?? undefined,
    highVig: match.highVig || undefined,
    pricingEdge: match.pricingEdge?.joined ? match.pricingEdge : undefined,
    excludeFromLocks: match.excludeFromLocks || undefined,
    excludeFromSlips: match.excludeFromSlips || undefined,
    betKings: match.betKings || undefined,
    formDna: slimFormDna(match.formDna),
    squadVerdict: slimSquadVerdict(match.squadVerdict),
    marketInvestigation: match.marketInvestigation?.triggered ? slimInvestigation(match.marketInvestigation) : undefined,
    xg: match.xg?.available ? { available: true, home: match.xg.home, away: match.xg.away, total: match.xg.total, source: match.xg.source } : undefined,
    dnaDecision: slimDnaDecision(match.dnaDecision),
    leagueGoalBenchmark: slimBenchmark(match.leagueGoalBenchmark),
    betexPick: match.betexPick || undefined,
    betkingPick: match.betkingPick || undefined,
    standingRulesApplied: true,
    oddsException: match.oddsException || match.top?.oddsException || undefined,
  });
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
    leagueGoalBenchmark: detail?.leagueGoalBenchmark || market?.leagueGoalBenchmark || null,
    eligible: market?.eligible,
  };
}

function slimMarket(market, match, marketId) {
  if (!market?.pick) return null;
  return dropEmpty({
    market: marketId || market.market,
    pick: market.pick,
    label: market.label || MARKETS[marketId]?.labels?.[market.pick] || market.pick,
    agreement: round(market.agreement, 3),
    agreeing: market.agreeing ?? 0,
    sources: market.sources ?? 0,
    blendedPick: round(market.blendedPick, 4),
    sportyOdds: round(market.sportyOdds, 2),
    valueEdge: round(market.valueEdge, 4),
    positiveEdge: Boolean(market.positiveEdge),
    oddsException: market.oddsException?.isException ? market.oddsException : undefined,
    eligible: market.eligible || undefined,
  });
}

function slimBreakdown(rows) {
  return (rows || []).slice(0, 24).map((row) => dropEmpty({
    source: row.source,
    name: row.name || row.source,
    pick: row.pick,
    label: row.label || row.pick,
    probability: round(row.probability, 3),
    predictedScore: row.predictedScore || undefined,
  }));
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

function slimBookedFeedIndex(bookedFeeds) {
  const next = {};
  for (const [id, feed] of Object.entries(bookedFeeds || {})) {
    next[id] = slimBookedFeed(feed, { includeLegs: false });
  }
  return next;
}

function packBookedFeed(feed, legs) {
  if (!feed) return feed;
  const variants = {};
  for (const [id, variant] of Object.entries(feed.variants || {})) {
    variants[id] = {
      ...slimBookedVariant(variant, false),
      legs: (variant.legs || []).map((leg) => rememberBookedLeg(legs, leg)),
    };
  }
  return dropEmpty({
    ...slimBookedFeed(feed, { includeLegs: false }),
    legs: (feed.legs || []).map((leg) => rememberBookedLeg(legs, leg)),
    variants: Object.keys(variants).length ? variants : undefined,
  });
}

function rememberBookedLeg(legs, leg) {
  const key = `${leg.matchId || leg.eventId}|${leg.market}|${leg.pick}`;
  if (!legs[key]) legs[key] = slimBookedLeg(leg);
  return key;
}

function slimBookedFeed(feed, { includeLegs }) {
  if (!feed) return feed;
  const variants = {};
  for (const [id, variant] of Object.entries(feed.variants || {})) {
    variants[id] = slimBookedVariant(variant, includeLegs);
  }
  return dropEmpty({
    id: feed.id,
    label: feed.label,
    sortLabel: feed.sortLabel,
    code: feed.code,
    loadUrl: feed.loadUrl,
    region: feed.region,
    legCount: feed.legCount,
    combinedOdds: feed.combinedOdds,
    totalOdds: feed.totalOdds,
    oddsMin: feed.oddsMin,
    oddsMax: feed.oddsMax,
    bookedAt: feed.bookedAt,
    error: feed.error,
    stale: feed.stale,
    reused: feed.reused,
    dayScope: feed.dayScope || undefined,
    date: feed.date || undefined,
    legs: includeLegs ? (feed.legs || []).map(slimBookedLeg) : [],
    variants: Object.keys(variants).length ? variants : undefined,
    slips: Array.isArray(feed.slips) ? feed.slips.map((slip) => slimBookedFeed(slip, { includeLegs })) : undefined,
    dateKey: feed.dateKey || undefined,
  });
}

function slimBookedVariant(variant, includeLegs) {
  return dropEmpty({
    id: variant.id,
    variant: variant.variant,
    label: variant.label,
    sortLabel: variant.sortLabel,
    code: variant.code,
    loadUrl: variant.loadUrl,
    region: variant.region,
    legCount: variant.legCount,
    combinedOdds: variant.combinedOdds,
    totalOdds: variant.totalOdds,
    oddsMin: variant.oddsMin,
    oddsMax: variant.oddsMax,
    bookedAt: variant.bookedAt,
    error: variant.error,
    stale: variant.stale,
    dayScope: variant.dayScope || undefined,
    date: variant.date || undefined,
    legs: includeLegs ? (variant.legs || []).map(slimBookedLeg) : [],
  });
}

function slimBookedLeg(leg) {
  return dropEmpty({
    matchId: leg.matchId,
    home: leg.home,
    away: leg.away,
    league: leg.league,
    kickoff: leg.kickoff,
    day: leg.day || accraDateKey(leg.kickoff) || undefined,
    market: leg.market,
    pick: leg.pick,
    label: leg.label,
    odds: leg.odds,
    agreeing: leg.agreeing,
    sources: leg.sources,
    oddsException: leg.oddsException?.isException ? leg.oddsException : undefined,
    eventId: leg.eventId,
    marketId: leg.marketId,
    specifier: leg.specifier ?? null,
    outcomeId: leg.outcomeId,
  });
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

function slimBetminesBoards(boards, { todayOnly = false, limit = 40, compact = false, includeTabs = false } = {}) {
  if (!boards) return undefined;
  const slimRow = (row) => (compact ? dropEmpty({
    id: row.id,
    matchId: row.matchId,
    home: row.home,
    away: row.away,
    league: row.league,
    kickoff: row.kickoff,
    dateKey: row.dateKey,
    market: row.market,
    pick: row.pick,
    label: row.label,
    odds: row.odds,
    score: row.score,
    agreeing: row.agreeing,
    sources: row.sources,
    consensus: row.consensus,
  }) : row);
  const slimTab = (tab) => {
    if (!tab) return { rows: [], today: [], week: [], days: [] };
    const sourceRows = todayOnly ? tab.today || [] : tab.rows || [];
    const rows = sourceRows.slice(0, limit).map(slimRow);
    return {
      rows,
      today: (tab.today || []).slice(0, limit).map(slimRow),
      week: todayOnly ? (tab.today || []).slice(0, limit).map(slimRow) : (tab.week || []).slice(0, limit).map(slimRow),
      days: todayOnly ? [] : (tab.days || []).map((day) => ({ dateKey: day.dateKey, rows: (day.rows || []).slice(0, limit).map(slimRow), slips: day.slips || [] })),
    };
  };
  return {
    generatedAt: boards.generatedAt || null,
    premium: Boolean(boards.premium),
    reachable: boards.reachable !== false,
    transport: boards.transport || null,
    xgAvailable: false,
    consensusMarket: slimTab(boards.consensusMarket),
    tabs: todayOnly && !includeTabs ? {} : Object.fromEntries(Object.entries(boards.tabs || {}).map(([id, tab]) => [id, slimTab(tab)])),
  };
}

function slimConsensusTiers(matches, now = new Date()) {
  const built = buildConsensusTiers(matches || [], { now, dayScope: 'today' });
  return dropEmpty({
    dayScope: 'today',
    date: built.date,
    minSources: built.minSources,
    tiers: (built.tiers || []).map((tier) => dropEmpty({
      id: tier.id,
      label: tier.label,
      pickCount: tier.pickCount,
      picks: (tier.legs || []).slice(0, 6).map((leg) => dropEmpty({
        matchId: leg.matchId,
        home: leg.home,
        away: leg.away,
        market: leg.market,
        pick: leg.pick,
        label: leg.label,
        odds: leg.odds,
        agreeing: leg.agreeing,
        sources: leg.sources,
      })),
    })),
    combined: dropEmpty({
      pickCount: built.combined?.pickCount || 0,
      label: 'Combined',
    }),
  });
}

function slimStreakCard(row) {
  return dropEmpty({
    id: row.id,
    home: row.home,
    away: row.away,
    league: row.league,
    kickoff: row.kickoff,
    dateKey: row.dateKey,
    kickoffIso: row.kickoffIso,
    dateLabel: row.dateLabel,
    dateBucket: row.dateBucket,
    streaks: row.streaks || [],
    streakScore: row.streakScore || 0,
    streakPick: row.streakPick || null,
    eligibility: row.eligibility,
    dnaReasons: row.dnaReasons || [],
    formSummary: row.formSummary || null,
    ftsSummary: row.ftsSummary || null,
    newsSummary: row.newsSummary || null,
    streakOnly: row.streakOnly || undefined,
    top: row.top || null,
  });
}

function slimSources(sources) {
  const next = {};
  for (const [id, source] of Object.entries(sources || {})) {
    next[id] = dropEmpty({
      name: source.name,
      category: source.category,
      weight: source.weight,
      baseWeight: source.baseWeight,
      sisterGroup: source.sisterGroup,
      ok: Boolean(source.ok),
      count: source.count || 0,
      ms: source.ms || 0,
      error: source.error || null,
      cached: source.cached || undefined,
      fallback: source.fallback || undefined,
      graded: source.graded || 0,
      hitRate: source.hitRate ?? null,
    });
  }
  return next;
}

function slimOdds(odds) {
  const next = {};
  for (const key of KEEP_ODDS_KEYS) {
    if (odds?.[key] != null) next[key] = round(odds[key], 2);
  }
  return next;
}

function slimFormDna(dna) {
  if (!dna?.available) return undefined;
  return {
    available: true,
    cup: Boolean(dna.cup),
    home: slimFormSide(dna.home),
    away: slimFormSide(dna.away),
  };
}

function slimFormSide(side) {
  if (!side) return null;
  return {
    played: side.played || 0,
    last5: side.last5 || '',
    last10: side.last10 || '',
    ppg: side.ppg ?? null,
    gfPg: side.gfPg ?? null,
    gaPg: side.gaPg ?? null,
    ftsRate: side.ftsRate ?? null,
    csRate: side.csRate ?? null,
  };
}

function slimTeamNews(news) {
  if (!news?.available) return undefined;
  const side = (row) => row ? {
    team: row.team,
    missingDefenders: row.missingDefenders || 0,
    missingAttackers: row.missingAttackers || 0,
    topScorerOut: Boolean(row.topScorerOut),
    xiStatus: row.xiStatus || null,
    out: (row.out || []).slice(0, 5).map((player) => ({ name: player.name, reason: player.reason || null })),
  } : null;
  return { available: true, cup: Boolean(news.cup), home: side(news.home), away: side(news.away) };
}

function slimSquadVerdict(verdict) {
  if (!verdict) return undefined;
  return dropEmpty({
    available: verdict.available,
    verdict: verdict.verdict,
    badge: verdict.badge,
    detail: verdict.detail,
    reasons: (verdict.reasons || []).slice(0, 4),
    recommended: verdict.recommended || undefined,
    excludeFromLocks: verdict.excludeFromLocks || undefined,
    excludeFromSlips: verdict.excludeFromSlips || undefined,
    formLine: verdict.formLine || undefined,
  });
}

function slimInvestigation(investigation) {
  return {
    triggered: true,
    verdict: investigation.verdict,
    driver: investigation.driver,
    headline: investigation.headline,
    oddsSummary: investigation.oddsSummary,
    reasons: (investigation.reasons || []).slice(0, 4),
    sourcesChecked: investigation.sourcesChecked || [],
  };
}

function slimDnaDecision(decision) {
  if (!decision) return undefined;
  return dropEmpty({
    consensus: decision.consensus,
    agreeing: decision.agreeing,
    sources: decision.sources,
    agreement: decision.agreement,
    form: decision.form,
    xg: decision.xg?.available ? decision.xg : { available: false },
    fts: decision.fts,
    reasons: (decision.reasons || []).slice(0, 6),
    aligned: decision.aligned,
    contradicts: decision.contradicts,
    score: decision.score,
    chosenMarket: decision.chosenMarket,
    chosenPick: decision.chosenPick,
    steppedDownFrom: decision.steppedDownFrom || undefined,
  });
}

function slimBenchmark(benchmark) {
  if (!benchmark) return undefined;
  return dropEmpty({
    league: benchmark.league,
    sample: benchmark.sample,
    sufficient: benchmark.sufficient,
    note: benchmark.note || undefined,
    matchXg: benchmark.matchXg,
    leagueAvgXg: benchmark.leagueAvgXg,
    xgAvailable: benchmark.xgAvailable,
    matchGoals: benchmark.matchGoals,
    leagueAvgGoals: benchmark.leagueAvgGoals,
    matchFts: benchmark.matchFts,
    leagueAvgFts: benchmark.leagueAvgFts,
    matchForm: benchmark.matchForm,
    leagueAvgForm: benchmark.leagueAvgForm,
    market: benchmark.market,
    pick: benchmark.pick,
  });
}

function slimMarketDna(dna) {
  if (!dna) return undefined;
  return {
    score: dna.score,
    aligned: dna.aligned,
    contradicts: dna.contradicts,
    reasons: (dna.reasons || []).slice(0, 4),
  };
}

function slimBooking(booking) {
  if (!booking?.eventId || !booking?.marketId || !booking?.outcomeId) return null;
  return {
    eventId: booking.eventId,
    marketId: String(booking.marketId),
    specifier: booking.specifier ?? null,
    outcomeId: String(booking.outcomeId),
  };
}

function slimTrackPick(row) {
  return dropEmpty({
    id: row.id,
    matchId: row.matchId,
    date: row.date,
    kickoff: row.kickoff,
    home: row.home,
    away: row.away,
    fixture: row.fixture || `${row.home} vs ${row.away}`,
    league: row.league,
    market: row.market,
    marketLabel: row.marketLabel,
    pick: row.pick,
    label: row.label,
    odds: row.odds ?? null,
    source: row.source,
    sourceName: row.sourceName,
    verdict: row.verdict || undefined,
    verdictLabel: row.verdictLabel || undefined,
    investigationHeadline: row.investigationHeadline || undefined,
    score: row.score,
    finalScore: row.finalScore,
    outcome: row.outcome,
    profit: row.profit,
    scoreSource: row.scoreSource,
    settledAt: row.settledAt,
  });
}

function slimTrackSource(row) {
  return {
    id: row.id,
    name: row.name,
    graded: row.graded || 0,
    wins: row.wins || 0,
    losses: row.losses || 0,
    voids: row.voids || 0,
    profit: row.profit || 0,
    stake: row.stake || 0,
    hitRate: row.hitRate ?? null,
    roi: row.roi ?? null,
    weight: row.weight ?? 1,
    baseWeight: row.baseWeight ?? 1,
    autoWeighted: Boolean(row.autoWeighted),
    weightBadge: row.weightBadge || `Base ${(row.baseWeight ?? 1).toFixed(2)}`,
  };
}

function pickTop(top) {
  return dropEmpty({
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
  });
}

function dropEmpty(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const next = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry === undefined) continue;
    next[key] = entry;
  }
  return next;
}

function round(value, digits) {
  const number = Number(value);
  if (!Number.isFinite(number)) return value ?? null;
  const factor = 10 ** digits;
  return Math.round(number * factor) / factor;
}
