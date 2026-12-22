import { mkdir, writeFile } from 'node:fs/promises';
import { attachSources, clusterFixtures } from './lib/match.mjs';
import { buildMatchConsensus } from './lib/consensus.mjs';
import { loadRegistry, registryWeights } from './adapters/registry.mjs';

const adapters = await loadRegistry();
const weights = registryWeights(adapters);
const started = Date.now();
const results = {};

await Promise.all(
  adapters.map(async (adapter) => {
    const t0 = Date.now();
    try {
      const payload = await adapter.pull();
      results[adapter.id] = {
        ok: true,
        count: payload.fixtures.length,
        ms: Date.now() - t0,
        error: null,
        region: payload.region || null,
        fixtures: payload.fixtures.map((fixture) => ({
          ...fixture,
          name: adapter.name,
          sisterGroup: adapter.sisterGroup || null,
        })),
      };
      console.log(`✓ ${adapter.name}: ${payload.fixtures.length} fixtures in ${Date.now() - t0}ms`);
    } catch (error) {
      results[adapter.id] = { ok: false, count: 0, ms: Date.now() - t0, error: error.message, fixtures: [] };
      console.warn(`✗ ${adapter.name}: ${error.message}`);
    }
  }),
);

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

const matched = attachSources(anchors, sourceFixtures);
const matches = matched
  .map((row) => toPublicMatch(row, weights))
  .filter((row) => Date.parse(row.kickoff) > Date.now() - 36e5)
  .sort((a, b) => a.kickoff.localeCompare(b.kickoff));

const multiSourceMatches = matches.filter((row) => row.sourceCount >= 2).length;
const highConsensusPicks = matches.filter((row) => (row.top?.sources || 0) >= 2 && (row.top?.agreement || 0) >= 0.8).length;
const topValueEdge = matches.reduce((best, row) => {
  const edge = row.top?.sources >= 2 ? row.top.valueEdge : null;
  return edge != null && (best == null || edge > best) ? edge : best;
}, null);

const feed = {
  product: 'BetAgree',
  title: 'Multi-Source Football Model Consensus',
  fetchedAt: new Date().toISOString(),
  anchor,
  weights,
  registry: adapters.map(({ id, name, category, weight, sisterGroup }) => ({ id, name, category, weight, sisterGroup })),
  sources: Object.fromEntries(
    adapters.map((adapter) => {
      const row = results[adapter.id] || { ok: false, count: 0, ms: 0, error: 'Not run' };
      return [
        adapter.id,
        {
          name: adapter.name,
          category: adapter.category,
          weight: adapter.weight,
          sisterGroup: adapter.sisterGroup || null,
          ok: row.ok,
          count: row.count,
          ms: row.ms,
          error: row.error,
          region: row.region || null,
        },
      ];
    }),
  ),
  matchedFixtures: matches.length,
  multiSourceMatches,
  highConsensusPicks,
  topValueEdge,
  matches,
};

if (!feed.matches.length) throw new Error('Consensus refresh produced no upcoming fixtures');

await mkdir('public/data', { recursive: true });
await writeFile('public/data/consensus.json', JSON.stringify(feed));
console.log(
  `Saved ${feed.matches.length} fixtures (${multiSourceMatches} multi-source) via ${anchor} in ${Date.now() - started}ms`,
);

function toPublicMatch(row, sourceWeights) {
  const espn = row.sources.espn;
  const consensus = buildMatchConsensus(row, { weights: sourceWeights });
  const sourceCount = Object.keys(row.sources).length;
  return {
    id: row.id,
    home: row.home,
    away: row.away,
    kickoff: row.kickoff,
    league: row.league || espn?.league || 'Football',
    homeLogo: row.homeLogo || espn?.homeLogo || null,
    awayLogo: row.awayLogo || espn?.awayLogo || null,
    form: espn?.form || null,
    odds: row.odds || {},
    implied: row.implied || consensus.sportyImplied,
    sourceCount,
    contributingSources: Object.keys(row.sources),
    markets: consensus.markets,
    top: consensus.top,
  };
}

