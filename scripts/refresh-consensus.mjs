import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { attachSources } from './lib/match.mjs';
import { buildMatchConsensus, sharpenMatch } from './lib/consensus.mjs';
import { buildBoardAnchors, fillMatchOdds, oddsCoverage } from './lib/board.mjs';
import { loadRegistry, registryWeights } from './adapters/registry.mjs';
import { mapPool, sleep } from './lib/http.mjs';
import { applyMatchSignals, autoWeight, isTopModel } from './lib/signals.mjs';
import {
  emptyAccuracy,
  emptyOddsHistory,
  gradePending,
  loadJsonState,
  mergePending,
  pendingFromMatches,
  publicAccuracy,
  snapshotOdds,
} from './lib/history.mjs';
import { pullFinishedResults } from './lib/results.mjs';
import { applyPricingEdge, normalizePricingEdgeFeed } from './lib/pricing-edge.mjs';
import { attachBetexPicks, buildBetexBoard } from './lib/betex-board.mjs';
import { attachBetkingPicks, buildBetkingBoard } from './lib/betking.mjs';
import { attachBetminesPicks, buildBetminesBoards, readBetminesSnapshot } from './lib/betmines.mjs';
import { bookBetminesFeeds } from './lib/betmines-book.mjs';
import { isSrlMatch, rejectSrlMatches } from './lib/srl.mjs';
import { bookFeeds } from './lib/sportybet-book.mjs';
import { buildAutomationMeta } from './lib/automation.mjs';
import { marketCoverage } from './lib/markets.mjs';
import { collectSquadIntel } from './lib/squad-intel.mjs';
import { applySquadVerdicts } from './lib/squad-verdict.mjs';
import { attachInvestigationToBoard, investigateHighOddsMatches } from './lib/high-odds-investigator.mjs';
import { applyPreferredTops } from './lib/avoid-ng.mjs';
import { applyStandingRules, FEED_RULES } from './lib/standing-rules.mjs';
import {
  applyStreakDna,
  buildStreakBoard,
  streakMatchFromFixture,
  summarizeStreaks,
  unmatchedStreakFixtures,
} from './lib/streak-dna.mjs';

const adapters = await loadRegistry();
const baseWeights = registryWeights(adapters);
const started = Date.now();
const results = {};

const [previousAccuracy, previousOdds, previousConsensus, finishedResults, pricingEdgeFeed] = await Promise.all([
  loadJsonState('public/data/accuracy.json', 'accuracy.json'),
  loadJsonState('public/data/odds-history.json', 'odds-history.json'),
  loadJsonState('public/data/consensus.json', 'consensus.json'),
  pullFinishedResults({ daysBack: 2 }).catch((error) => {
    console.warn(`Finished-score pull skipped: ${error.message}`);
    return [];
  }),
  loadPricingEdgeFeed(),
]);

const SOURCE_CONCURRENCY = 16;
const SOURCE_TIMEOUT_MS = 35000;
const SOURCE_BUDGET_MS = 55000;
const RETRY_DELAYS_MS = [1500, 3500];
const SLOW_SOURCES = new Set(['sportybet', 'espn', 'pinnacle', 'statarea', 'footystats', 'betexplorer_streaks', 'betking', 'betmines']);
const PRIORITY_SOURCES = ['sportybet'];

function isTransientFailure(error) {
  const message = String(error?.message || error || '');
  if (/cloudflare|captcha|HTTP 403|HTTP 401|HTTP 404/i.test(message)) return false;
  return /fetch failed|timeout|timed out|aborted|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|HTTP 5\d\d|HTTP 429|network|socket/i.test(message);
}

function decorateFixtures(adapter, fixtures, extra = {}) {
  return fixtures.map((fixture) => ({
    ...fixture,
    name: adapter.name,
    category: adapter.category,
    sisterGroup: adapter.sisterGroup || null,
    ...extra,
  }));
}

function fallbackFixtures(adapter) {
  const now = Date.now();
  const fixtures = [];
  for (const match of previousConsensus?.matches || []) {
    const kickoff = Date.parse(match.kickoff);
    if (Number.isFinite(kickoff) && kickoff <= now) continue;
    const markets = {};
    for (const [marketId, market] of Object.entries(match.markets || {})) {
      const row = (market?.breakdown || []).find((item) => item.source === adapter.id);
      if (!row?.pick) continue;
      markets[marketId] = {
        pick: row.pick,
        probability: row.probability,
        probs: row.probs || undefined,
        predictedScore: row.predictedScore || undefined,
      };
    }
    if (!Object.keys(markets).length) continue;
    fixtures.push({
      home: match.home,
      away: match.away,
      kickoff: match.kickoff,
      league: match.league || null,
      markets,
      cached: true,
    });
  }
  return fixtures;
}

async function pullAdapter(adapter) {
  const t0 = Date.now();
  const slow = SLOW_SOURCES.has(adapter.id);
  const budgetMs = adapter.id === 'betmines' ? (adapter.timeoutMs || 180000) : (slow ? 120000 : SOURCE_BUDGET_MS);
  let lastError = null;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    const remaining = budgetMs - (Date.now() - t0);
    if (remaining < 2500) break;
    try {
      const timeoutMs = Math.min(adapter.timeoutMs || (slow ? 120000 : SOURCE_TIMEOUT_MS), remaining);
      const payload = await withTimeout(adapter.pull(), timeoutMs, adapter.name);
      const fixtures = Array.isArray(payload?.fixtures) ? payload.fixtures : [];
      if (fixtures.length) {
        results[adapter.id] = {
          ok: true,
          count: fixtures.length,
          ms: Date.now() - t0,
          error: null,
          region: payload.region || null,
          cached: false,
          fixtures: decorateFixtures(adapter, fixtures),
        };
        console.log(`✓ ${adapter.name}: ${fixtures.length} fixtures in ${Date.now() - t0}ms`);
        return;
      }
      lastError = new Error(`${adapter.name} returned no fixtures`);
    } catch (error) {
      lastError = error;
    }
    if (!isTransientFailure(lastError) || attempt === RETRY_DELAYS_MS.length) break;
    const delay = RETRY_DELAYS_MS[attempt];
    if (Date.now() - t0 + delay + 2500 > budgetMs) break;
    console.warn(`↻ ${adapter.name}: ${lastError.message}; retrying in ${delay}ms`);
    await sleep(delay);
  }

  const cached = fallbackFixtures(adapter);
  if (cached.length) {
    results[adapter.id] = {
      ok: true,
      count: cached.length,
      ms: Date.now() - t0,
      error: `Cached fallback after: ${lastError?.message || 'source failed'}`,
      cached: true,
      fallback: true,
      fixtures: decorateFixtures(adapter, cached, { cached: true }),
    };
    console.warn(`↺ ${adapter.name}: using ${cached.length} cached upcoming fixtures`);
    return;
  }

  results[adapter.id] = {
    ok: false,
    count: 0,
    ms: Date.now() - t0,
    error: lastError?.message || `${adapter.name} returned no fixtures`,
    fixtures: [],
  };
  console.warn(`✗ ${adapter.name}: ${results[adapter.id].error}`);
}

const priorityAdapters = adapters.filter((adapter) => PRIORITY_SOURCES.includes(adapter.id));
const remainingAdapters = adapters.filter((adapter) => !PRIORITY_SOURCES.includes(adapter.id));
for (const adapter of priorityAdapters) await pullAdapter(adapter);
await mapPool(remainingAdapters, SOURCE_CONCURRENCY, pullAdapter);

const sporty = results.sportybet?.fixtures || [];
const espn = results.espn?.fixtures || [];
const builtBoard = buildBoardAnchors({
  sporty,
  espn,
  results,
  adapters,
  previousMatches: previousConsensus?.matches || [],
});
const anchors = builtBoard.anchors;
const anchor = builtBoard.anchor;

if (!anchors.length) {
  throw new Error('No fixtures available from SportyBet, ESPN, clustered sources, or previous consensus');
}

const sourceFixtures = Object.fromEntries(
  Object.entries(results).map(([id, row]) => [id, row.fixtures || []]),
);

let accuracy = previousAccuracy && Array.isArray(previousAccuracy.pending) ? previousAccuracy : emptyAccuracy();
if ((!accuracy.pending || !accuracy.pending.length) && previousConsensus?.matches?.length) {
  accuracy = { ...accuracy, pending: pendingFromMatches(previousConsensus.matches) };
}
accuracy = gradePending(
  {
    ...accuracy,
    pending: mergePending(accuracy.pending, pendingFromMatches(previousConsensus?.matches || []), accuracy.gradedIds),
  },
  finishedResults,
);

const weights = Object.fromEntries(
  adapters.map((adapter) => [adapter.id, autoWeight(baseWeights[adapter.id], accuracy.sources?.[adapter.id])]),
);

const matched = attachSources(anchors, sourceFixtures).map((row) =>
  fillMatchOdds(row, {
    previousMatches: previousConsensus?.matches || [],
    previousHistory: previousOdds,
  }),
);
const built = matched
  .map((row) => toPublicMatch(row, weights))
  .filter((row) => Date.parse(row.kickoff) > Date.now() - 36e5 && !isSrlMatch(row))
  .sort((a, b) => a.kickoff.localeCompare(b.kickoff));

const fetchedAt = new Date().toISOString();
const oddsState = snapshotOdds(previousOdds && previousOdds.matches ? previousOdds : emptyOddsHistory(), built, fetchedAt);
const signaled = oddsState.matches.map((match) => applyMatchSignals(match, { previousOdds: match.previousOdds }));
const priced = applyPricingEdge(signaled, pricingEdgeFeed);
const betkingFixtures = rejectSrlMatches(results.betking?.fixtures || previousBetkingFixtures(previousConsensus));
const streakFixtures = results.betexplorer_streaks?.fixtures || previousStreakFixtures(previousConsensus);
const unmatchedStreaks = unmatchedStreakFixtures(streakFixtures, priced).map((row, index) => streakMatchFromFixture(row, index));
const intelPool = unmatchedStreaks.length ? [...priced, ...unmatchedStreaks] : priced;
const squad = await collectSquadIntel(intelPool).catch((error) => {
  console.warn(`Squad intelligence skipped: ${error.message}`);
  return { matches: intelPool, stats: { error: error.message, ms: 0 }, cache: null };
});
const judgedAll = applySquadVerdicts(squad.matches);
const judgedBase = applyStreakDna(
  judgedAll.filter((row) => !row.streakOnly),
  { cache: squad.cache || null },
);
const investigated = await investigateHighOddsMatches(judgedBase, { liveNews: true }).catch((error) => {
  console.warn(`High-odds investigation skipped: ${error.message}`);
  return { matches: judgedBase, stats: { investigated: 0, trap: 0, caution: 0, value: 0, error: error.message } };
});
const judgedIntel = investigated.matches;
const betexBoard = attachInvestigationToBoard(buildBetexBoard(pricingEdgeFeed, judgedIntel), judgedIntel);
const betKingBoard = attachInvestigationToBoard(buildBetkingBoard(betkingFixtures, judgedIntel), judgedIntel);
const preferred = applyPreferredTops(attachBetkingPicks(attachBetexPicks(judgedIntel, betexBoard), betKingBoard));
const ruled = applyStandingRules(preferred);
const betminesSnapshot = await readBetminesSnapshot();
let betminesBoards = buildBetminesBoards(betminesSnapshot, ruled.matches, {
  sourceWeight: results.betmines?.ok ? (adapters.find((adapter) => adapter.id === 'betmines')?.weight || 1.15) : 1.15,
});
if (!(betminesSnapshot?.fixtures || []).length) {
  try {
    const previous = JSON.parse(await readFile('public/data/consensus.json', 'utf8'));
    if (previous?.betminesBoards?.consensusMarket?.week?.length || previous?.betminesBoards?.tabs?.suggested?.week?.length) {
      betminesBoards = previous.betminesBoards;
      console.warn('BetMines pull missed this run; keeping the previous ranked boards');
    }
  } catch {
    /* previous boards are optional */
  }
}
const judged = attachBetminesPicks(ruled.matches, betminesBoards);
const leagueBaselines = ruled.leagueBaselines;
const extraStreaks = applyStreakDna(
  judgedAll.filter((row) => row.streakOnly),
  { cache: squad.cache || null },
);
const streakBoard = buildStreakBoard(judged, extraStreaks, { cache: squad.cache || null });
const streakStats = summarizeStreaks(streakBoard);
const bookedFeeds = await bookFeeds(judged, {
  region: results.sportybet?.region || 'gh',
  previous: previousConsensus?.bookedFeeds || null,
}).catch((error) => {
  console.warn(`SportyBet feed booking skipped: ${error.message}`);
  return previousConsensus?.bookedFeeds || {};
});
const betminesBooked = await bookBetminesFeeds(betminesBoards, judged, {
  region: results.sportybet?.region || 'gh',
  previous: previousConsensus?.bookedFeeds || null,
}).catch((error) => {
  console.warn(`BetMines SportyBet booking skipped: ${error.message}`);
  return {};
});
Object.assign(bookedFeeds, betminesBooked);
const matches = judged;

accuracy.pending = mergePending(accuracy.pending, pendingFromMatches(matches), accuracy.gradedIds);
const accuracyPublic = publicAccuracy(accuracy, adapters);
const topModelIds = adapters.filter((adapter) => isTopModel(accuracy.sources?.[adapter.id])).map((adapter) => adapter.id);

const liveSources = adapters.filter((adapter) => results[adapter.id]?.ok && results[adapter.id]?.count > 0);
const independentVoices = new Set(liveSources.map((adapter) => adapter.sisterGroup || adapter.id)).size;
const registeredVoices = new Set(adapters.map((adapter) => adapter.sisterGroup || adapter.id)).size;
const multiSourceMatches = matches.filter((row) => row.sourceCount >= 2).length;
const highConsensusPicks = matches.filter((row) => (row.top?.sources || 0) >= 2 && (row.top?.agreement || 0) >= 0.8).length;
const trapAlerts = matches.filter((row) => row.trap?.alert).length;
const chaosMatches = matches.filter((row) => row.chaos?.high).length;
const steamConfirmed = matches.filter((row) => row.steam?.confirmed).length;
const oddsBaseline = matches.every((row) => !row.previousOdds) ? 'collecting' : 'live';
const coverage = oddsCoverage(matches);
const topValueEdge = matches.reduce((best, row) => {
  const edge = row.top?.sources >= 2 ? row.top.valueEdge : null;
  return edge != null && (best == null || edge > best) ? edge : best;
}, null);

const feed = {
  product: 'BetAgree',
  title: 'Multi-Source Football Model Consensus',
  fetchedAt,
  anchor,
  weights,
  baseWeights,
  registry: adapters.map(({ id, name, category, weight, sisterGroup }) => ({
    id,
    name,
    category,
    weight: weights[id],
    baseWeight: weight,
    sisterGroup,
  })),
  sources: Object.fromEntries(
    adapters.map((adapter) => {
      const row = results[adapter.id] || { ok: false, count: 0, ms: 0, error: 'Not run' };
      const stats = accuracyPublic.sources[adapter.id];
      return [
        adapter.id,
        {
          name: adapter.name,
          category: adapter.category,
          weight: weights[adapter.id],
          baseWeight: adapter.weight,
          sisterGroup: adapter.sisterGroup || null,
          ok: row.ok,
          count: row.count,
          ms: row.ms,
          error: row.error,
          cached: Boolean(row.cached),
          fallback: Boolean(row.fallback),
          region: row.region || null,
          graded: stats?.graded || 0,
          hitRate: stats?.hitRate ?? null,
          brier: stats?.brier ?? null,
          trackingLabel: stats?.label || null,
          topModel: topModelIds.includes(adapter.id),
        },
      ];
    }),
  ),
  accuracy: accuracyPublic,
  topModelIds,
  history: {
    odds: oddsBaseline,
    accuracy: accuracyPublic.status,
    finishedResults: finishedResults.length,
  },
  registeredSources: adapters.length,
  liveSources: liveSources.length,
  independentVoices,
  registeredVoices,
  matchedFixtures: matches.length,
  leagueBaselines,
  rules: FEED_RULES,
  oddsCoverage: coverage,
  multiSourceMatches,
  highConsensusPicks,
  trapAlerts,
  chaosMatches,
  steamConfirmed,
  topValueEdge,
  squadIntel: squad.stats || null,
  squadVerdicts: {
    confirm: matches.filter((row) => row.squadVerdict?.verdict === 'confirm').length,
    flag: matches.filter((row) => row.squadVerdict?.verdict === 'flag').length,
    downgrade: matches.filter((row) => row.squadVerdict?.verdict === 'downgrade').length,
    form: matches.filter((row) => row.formDna?.available).length,
  },
  highOddsIntel: investigated.stats || {
    investigated: matches.filter((row) => row.marketInvestigation?.triggered).length,
    trap: matches.filter((row) => row.marketInvestigation?.verdict === 'trap').length,
    caution: matches.filter((row) => row.marketInvestigation?.verdict === 'caution').length,
    value: matches.filter((row) => row.marketInvestigation?.verdict === 'value').length,
  },
  streakStats,
  streakBoard: streakBoard.map(slimStreakCard),
  betexBoard,
  betKingBoard,
  betminesBoards,
  marketCoverage: marketCoverage(matches),
  bookedFeeds,
  matches: matches.map(slimPublicMatch),
};
feed.automation = buildAutomationMeta(feed);

if (!feed.matches.length) throw new Error('Consensus refresh produced no upcoming fixtures');

await mkdir('public/data', { recursive: true });
await mkdir('data', { recursive: true });
await writeFile('data/consensus-pipeline.json', JSON.stringify(feed));
await writeFile('public/data/consensus.json', JSON.stringify(feed));
await writeFile('data/accuracy-pipeline.json', JSON.stringify(accuracy));
await writeFile('public/data/accuracy.json', JSON.stringify(accuracy));
await writeFile('public/data/odds-history.json', JSON.stringify(oddsState.history));
const { publishLiteFeeds } = await import('./publish-lite-feeds.mjs');
await publishLiteFeeds({ consensusPath: 'data/consensus-pipeline.json' });
console.log(
  `Saved ${feed.matches.length} fixtures (${multiSourceMatches} multi-source, ${trapAlerts} traps, ${chaosMatches} chaos, ${steamConfirmed} steam) via ${anchor} in ${Date.now() - started}ms`,
);
console.log(
  `SportyBet ${results.sportybet?.ok ? 'ok' : 'fallback'}: ${results.sportybet?.count || 0} fixtures in ${results.sportybet?.ms || 0}ms`,
);
console.log(
  `Odds coverage: 1X2 ${coverage.oneXtwo}/${coverage.total} (${coverage.oneXtwoPct}%), O/U 2.5 ${coverage.ou25}/${coverage.total} (${coverage.ou25Pct}%), BTTS ${coverage.btts}/${coverage.total} (${coverage.bttsPct}%), DC ${coverage.doubleChance}/${coverage.total} (${coverage.doubleChancePct}%)`,
);
console.log(
  `Expanded markets: ${Object.entries(feed.marketCoverage?.counts || {}).map(([id, count]) => `${id} ${count}`).join(', ')}`,
);
console.log(
  `Booked feeds: ${bookedFeedSummary(bookedFeeds) || 'none'}`,
);
console.log(
  `Sources ${liveSources.length}/${adapters.length} live, ${independentVoices} independent voices`,
);
console.log(
  `Accuracy ${accuracyPublic.status}: ${accuracyPublic.gradedMatches} graded matches, ${finishedResults.length} finished scores, odds baseline ${oddsBaseline}`,
);
console.log(
  `Squad intel: 365 matched ${squad.stats?.scores365Matched || 0}, games ${squad.stats?.scores365Games || 0}, SG teams ${squad.stats?.sportsGamblerTeams || 0}, RW ${squad.stats?.rotowireMatches || 0}, form ${feed.squadVerdicts.form}, confirm ${feed.squadVerdicts.confirm}, flag ${feed.squadVerdicts.flag}, downgrade ${feed.squadVerdicts.downgrade} in ${squad.stats?.ms || 0}ms`,
);
console.log(
  `Streaks: ${streakStats.total} total, ${streakStats.eligible} eligible, ${streakStats.flagged} flagged, ${streakStats.excluded} excluded, today ${streakStats.today}, long week ${streakStats.longWeek}`,
);
console.log(
  `BetEX board ${betexBoard.length} legs · BetKing board ${betKingBoard.length} picks · BetMines × Consensus ${betminesBoards.consensusMarket?.today?.length || 0} today · SRL excluded`,
);
console.log(
  `High-odds intel: ${feed.highOddsIntel?.investigated || 0} investigated, ${feed.highOddsIntel?.trap || 0} traps, ${feed.highOddsIntel?.caution || 0} caution, ${feed.highOddsIntel?.value || 0} value`,
);

function bookedFeedSummary(bookedFeeds) {
  const parts = [];
  for (const row of Object.values(bookedFeeds || {})) {
    if (row?.code) parts.push(`${row.id}=${row.code}/${row.legCount}`);
    if (!row?.variants) continue;
    for (const [variant, booked] of Object.entries(row.variants)) {
      if (variant === 'market' || !booked?.code) continue;
      parts.push(`${row.id}:${variant}=${booked.code}/${booked.legCount}`);
    }
  }
  return parts.join(', ');
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function loadPricingEdgeFeed() {
  const raw = await loadJsonState('public/data/pricing-edge.json', 'pricing-edge.json');
  return raw ? normalizePricingEdgeFeed(raw) : null;
}

function previousBetkingFixtures(previous) {
  return rejectSrlMatches(previous?.betKingBoard || []).map((row) => ({
    id: row.betkingId || row.id,
    home: row.home,
    away: row.away,
    kickoff: row.kickoff,
    league: row.league,
    odds: row.betkingOdds || {},
    markets: {},
    popular: row.popular,
  }));
}

function previousStreakFixtures(previous) {
  return (previous?.streakBoard || [])
    .filter((row) => row?.home && row?.away)
    .map((row) => ({
      home: row.home,
      away: row.away,
      kickoff: row.kickoff,
      league: row.league || null,
      markets: row.markets || {},
      streaks: row.streaks || [],
      streakScore: row.streakScore || 0,
      streakPick: row.streakPick || null,
    }));
}

function slimStreakCard(row) {
  const { markets, odds, top, formDna, teamNews, squadVerdict, ...rest } = row;
  return {
    ...rest,
    top: top
      ? {
          market: top.market,
          pick: top.pick,
          label: top.label,
          sportyOdds: top.sportyOdds ?? null,
          agreement: top.agreement ?? null,
          sources: top.sources ?? 0,
          booking: top.booking || null,
        }
      : null,
    formDna: formDna || null,
    teamNews: teamNews || null,
    squadVerdict: squadVerdict || null,
  };
}

function toPublicMatch(row, sourceWeights) {
  const espn = row.sources.espn;
  const consensus = buildMatchConsensus(row, { weights: sourceWeights });
  const sourceCount = Object.keys(row.sources).length;
  return sharpenMatch({
    id: row.id,
    home: row.home,
    away: row.away,
    kickoff: row.kickoff,
    league: row.league || espn?.league || 'Football',
    homeLogo: row.homeLogo || espn?.homeLogo || null,
    awayLogo: row.awayLogo || espn?.awayLogo || null,
    form: espn?.form || null,
    odds: roundOdds(row.odds || {}),
    oddsSources: row.oddsSources || null,
    oddsMeta: row.oddsMeta || null,
    outcomeIds: row.outcomeIds || row.sources?.sportybet?.outcomeIds || null,
    selections: compactSelections(row.selections || row.sources?.sportybet?.selections || null),
    implied: row.implied || consensus.sportyImplied,
    vig1x2Pct: row.vig1x2Pct ?? row.sources?.sportybet?.vig1x2Pct ?? null,
    highVig: Boolean(row.highVig ?? row.sources?.sportybet?.highVig),
    fair1x2: row.fair1x2 || row.sources?.sportybet?.fair1x2 || null,
    fairDc: row.fairDc || row.sources?.sportybet?.fairDc || null,
    sourceCount,
    contributingSources: Object.keys(row.sources),
    markets: consensus.markets,
    top: consensus.top,
    streaks: row.sources?.betexplorer_streaks?.streaks || [],
    streakScore: row.sources?.betexplorer_streaks?.streakScore || 0,
    streakPick: row.sources?.betexplorer_streaks?.streakPick || null,
    xg: row.sources?.footystats?.xg
      ? { ...row.sources.footystats.xg, source: 'footystats' }
      : row.xg || null,
  });
}

function slimPublicMatch(match) {
  const markets = {};
  for (const [marketId, market] of Object.entries(match.markets || {})) {
    if (!market?.pick) {
      markets[marketId] = { market: marketId, pick: null, sources: 0, breakdown: [] };
      continue;
    }
    markets[marketId] = market;
  }
  const topMarket = match.top?.market && markets[match.top.market] ? markets[match.top.market] : match.top;
  const top = topMarket
    ? {
        market: topMarket.market,
        pick: topMarket.pick,
        label: topMarket.label,
        agreement: topMarket.agreement,
        agreeing: topMarket.agreeing,
        sources: topMarket.sources,
        blendedPick: topMarket.blendedPick,
        sportyImplied: topMarket.sportyImplied,
        sportyOdds: topMarket.sportyOdds,
        valueEdge: topMarket.valueEdge,
        positiveEdge: topMarket.positiveEdge,
        booking: topMarket.booking || null,
        breakdown: topMarket.breakdown || [],
        oddsException: topMarket.oddsException || match.oddsException || null,
        dna: topMarket.dna || null,
        leagueGoalBenchmark: topMarket.leagueGoalBenchmark || match.leagueGoalBenchmark || null,
        agreeing: topMarket.agreeing,
        sources: topMarket.sources,
      }
    : null;
  const { selections, outcomeIds, oddsSources, fairImplied, implied, previousOdds, openingOdds, contributingSources, ...rest } = match;
  return {
    ...rest,
    markets,
    top,
  };
}

function roundOdds(odds) {
  return Object.fromEntries(Object.entries(odds || {}).map(([key, value]) => {
    const n = Number(value);
    return [key, Number.isFinite(n) ? Math.round(n * 100) / 100 : value];
  }));
}

function compactSelections(selections) {
  if (!selections) return null;
  return Object.fromEntries(Object.entries(selections).map(([marketId, row]) => [
    marketId,
    {
      marketId: row.marketId,
      specifier: row.specifier ?? null,
      outcomes: Object.fromEntries(Object.entries(row.outcomes || {}).map(([pick, outcome]) => [
        pick,
        { outcomeId: outcome.outcomeId, odds: outcome.odds },
      ])),
    },
  ]));
}
