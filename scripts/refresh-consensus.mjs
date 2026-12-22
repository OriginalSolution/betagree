import { mkdir, writeFile } from 'node:fs/promises';
import { attachSources, clusterFixtures } from './lib/match.mjs';
import { buildMatchConsensus, sharpenMatch } from './lib/consensus.mjs';
import { loadRegistry, registryWeights } from './adapters/registry.mjs';
import { mapPool } from './lib/http.mjs';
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

const SOURCE_CONCURRENCY = 12;
const SOURCE_TIMEOUT_MS = 25000;
const SLOW_SOURCES = new Set(['sportybet', 'espn', 'statarea', 'footystats']);

await mapPool(adapters, SOURCE_CONCURRENCY, async (adapter) => {
  const t0 = Date.now();
  try {
    const timeoutMs = adapter.timeoutMs || (SLOW_SOURCES.has(adapter.id) ? 120000 : SOURCE_TIMEOUT_MS);
    const payload = await withTimeout(adapter.pull(), timeoutMs, adapter.name);
    const fixtures = Array.isArray(payload?.fixtures) ? payload.fixtures : [];
    results[adapter.id] = {
      ok: fixtures.length > 0,
      count: fixtures.length,
      ms: Date.now() - t0,
      error: fixtures.length ? null : `${adapter.name} returned no fixtures`,
      region: payload.region || null,
      fixtures: fixtures.map((fixture) => ({
        ...fixture,
        name: adapter.name,
        category: adapter.category,
        sisterGroup: adapter.sisterGroup || null,
      })),
    };
    if (fixtures.length) console.log(`✓ ${adapter.name}: ${fixtures.length} fixtures in ${Date.now() - t0}ms`);
    else console.warn(`✗ ${adapter.name}: returned no fixtures`);
  } catch (error) {
    results[adapter.id] = { ok: false, count: 0, ms: Date.now() - t0, error: error.message, fixtures: [] };
    console.warn(`✗ ${adapter.name}: ${error.message}`);
  }
});

const sporty = results.sportybet?.fixtures || [];
const espn = results.espn?.fixtures || [];
let anchor = 'sportybet';
let anchors = sporty.map((row) => ({
  ...row,
  sources: { sportybet: row },
}));

if (!anchors.length && espn.length) {
  anchor = 'espn';
  anchors = espn.map((row) => ({
    id: `espn:${row.id}`,
    home: row.home,
    away: row.away,
    kickoff: row.kickoff,
    league: row.league,
    homeLogo: row.homeLogo,
    awayLogo: row.awayLogo,
    odds: row.odds || {},
    sources: { espn: row },
  }));
}

if (!anchors.length) {
  anchor = 'cluster';
  const pool = Object.values(results).flatMap((row) => row.fixtures || []);
  anchors = clusterFixtures(pool).map((cluster, index) => ({
    id: `cluster:${index + 1}`,
    home: cluster.anchor.home,
    away: cluster.anchor.away,
    kickoff: cluster.anchor.kickoff,
    league: cluster.anchor.league || 'Football',
    odds: cluster.anchor.odds || {},
    sources: {},
  }));
}

if (!anchors.length) {
  throw new Error('No fixtures available from SportyBet, ESPN, or fallback sources');
}

const sourceFixtures = Object.fromEntries(
  Object.entries(results)
    .filter(([id]) => id !== (anchor === 'sportybet' ? 'sportybet' : anchor === 'espn' ? 'espn' : ''))
    .map(([id, row]) => [id, row.fixtures || []]),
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

const matched = attachSources(anchors, sourceFixtures);
const built = matched
  .map((row) => toPublicMatch(row, weights))
  .filter((row) => Date.parse(row.kickoff) > Date.now() - 36e5)
  .sort((a, b) => a.kickoff.localeCompare(b.kickoff));

const fetchedAt = new Date().toISOString();
const oddsState = snapshotOdds(previousOdds && previousOdds.matches ? previousOdds : emptyOddsHistory(), built, fetchedAt);
const signaled = oddsState.matches.map((match) => applyMatchSignals(match, { previousOdds: match.previousOdds }));
const matches = applyPricingEdge(signaled, pricingEdgeFeed);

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
  multiSourceMatches,
  highConsensusPicks,
  trapAlerts,
  chaosMatches,
  steamConfirmed,
  topValueEdge,
  matches,
};

if (!feed.matches.length) throw new Error('Consensus refresh produced no upcoming fixtures');

await mkdir('public/data', { recursive: true });
await writeFile('public/data/consensus.json', JSON.stringify(feed));
await writeFile('public/data/accuracy.json', JSON.stringify(accuracy));
await writeFile('public/data/odds-history.json', JSON.stringify(oddsState.history));
console.log(
  `Saved ${feed.matches.length} fixtures (${multiSourceMatches} multi-source, ${trapAlerts} traps, ${chaosMatches} chaos, ${steamConfirmed} steam) via ${anchor} in ${Date.now() - started}ms`,
);
console.log(
  `Sources ${liveSources.length}/${adapters.length} live, ${independentVoices} independent voices`,
);
console.log(
  `Accuracy ${accuracyPublic.status}: ${accuracyPublic.gradedMatches} graded matches, ${finishedResults.length} finished scores, odds baseline ${oddsBaseline}`,
);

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
    odds: row.odds || {},
    outcomeIds: row.outcomeIds || row.sources?.sportybet?.outcomeIds || null,
    implied: row.implied || consensus.sportyImplied,
    vig1x2Pct: row.vig1x2Pct ?? row.sources?.sportybet?.vig1x2Pct ?? null,
    highVig: Boolean(row.highVig ?? row.sources?.sportybet?.highVig),
    fair1x2: row.fair1x2 || row.sources?.sportybet?.fair1x2 || null,
    fairDc: row.fairDc || row.sources?.sportybet?.fairDc || null,
    sourceCount,
    contributingSources: Object.keys(row.sources),
    markets: consensus.markets,
    top: consensus.top,
  });
}
