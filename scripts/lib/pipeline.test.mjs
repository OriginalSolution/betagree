import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureSimilarity, normalizeTeam, teamSimilarity, withinKickoffWindow } from './normalize.mjs';
import { matchFixture } from './match.mjs';
import { blendProbs, consensusForMarket, valueEdge } from './consensus.mjs';
import { impliedFromDecimal, impliedFromOdds } from './odds.mjs';
import { loadRegistry } from '../adapters/registry.mjs';

test('normalizes accents, club prefixes, and aliases', () => {
  assert.equal(normalizeTeam('FC Internazionale'), 'internazionale');
  assert.equal(normalizeTeam('Inter'), 'internazionale');
  assert.equal(normalizeTeam('Atlético Madrid'), 'atletico madrid');
  assert.equal(normalizeTeam('Sp Lisbon'), 'sporting cp');
  assert.equal(normalizeTeam('Man Utd'), 'manchester united');
  assert.ok(teamSimilarity('Inter Milan', 'Internazionale') > 0.9);
  assert.ok(teamSimilarity('Sporting CP', 'Sp Lisbon') > 0.9);
});

test('scores fixture similarity without swapping home and away', () => {
  const same = fixtureSimilarity('Aston Villa', 'Leeds United', 'Aston Villa FC', 'Leeds');
  assert.ok(same.score > 0.85);
  assert.equal(same.swapped, false);
  const swapped = fixtureSimilarity('Aston Villa', 'Leeds United', 'Leeds United', 'Aston Villa');
  assert.equal(swapped.swapped, true);
});

test('matches fixtures inside a two-hour kickoff window', () => {
  const anchor = { home: 'Inter', away: 'Lazio', kickoff: '2026-12-22T20:00:00.000Z' };
  const candidates = [
    { home: 'Internazionale', away: 'Lazio', kickoff: '2026-12-22T21:00:00.000Z', id: 'ok' },
    { home: 'Internazionale', away: 'Lazio', kickoff: '2026-12-23T02:00:00.000Z', id: 'late' },
    { home: 'Inter', away: 'Lazio', kickoff: '2026-12-22T20:10:00.000Z', id: 'best' },
  ];
  const hit = matchFixture(anchor, candidates);
  assert.equal(hit.candidate.id, 'best');
  assert.equal(withinKickoffWindow(anchor.kickoff, candidates[1].kickoff, 2), false);
});

test('computes agreement, blended probability, and value edge', () => {
  const match = {
    odds: { homeWin: 2.5, draw: 3.4, awayWin: 2.9 },
    sources: {
      statarea: { markets: { '1x2': { pick: 'home', probs: { home: 0.55, draw: 0.25, away: 0.2 } } } },
      zulubet: { markets: { '1x2': { pick: 'home', probs: { home: 0.5, draw: 0.28, away: 0.22 } } } },
      vitibet: { markets: { '1x2': { pick: 'home', probs: { home: 0.6, draw: 0.22, away: 0.18 } } } },
      olbg: { markets: { '1x2': { pick: 'away', probs: { home: 0.3, draw: 0.3, away: 0.4 } } } },
    },
  };
  const implied = impliedFromOdds({ home: 2.5, draw: 3.4, away: 2.9 });
  const market = consensusForMarket(match, '1x2', { '1x2': implied });
  assert.equal(market.pick, 'home');
  assert.equal(market.agreeing, 3);
  assert.equal(market.sources, 4);
  assert.equal(market.agreement, 0.75);
  assert.ok(market.blended.home > 0.45);
  const edge = valueEdge(market.blended.home, implied.home);
  assert.equal(market.valueEdge, Math.round(edge * 10000) / 10000);
  assert.equal(market.positiveEdge, edge > 0);
});

test('discovers drop-in adapters from the plugin registry', async () => {
  const adapters = await loadRegistry();
  const ids = adapters.map((adapter) => adapter.id);
  assert.ok(ids.includes('sportybet'));
  assert.ok(ids.includes('pinnacle'));
  assert.ok(ids.includes('footystats'));
  assert.ok(adapters.length >= 110);
  assert.ok(adapters.some((adapter) => adapter.id === 'clubelo'));
  assert.ok(adapters.some((adapter) => adapter.sisterGroup === 'beta_web_network'));
  for (const adapter of adapters) {
    assert.equal(typeof adapter.pull, 'function');
    assert.ok(adapter.name);
    assert.ok(adapter.category);
    assert.ok(adapter.weight > 0);
  }
});

test('sister sites share one group vote instead of double-counting', () => {
  const match = {
    odds: { homeWin: 2.1, draw: 3.3, awayWin: 3.6 },
    sources: {
      predictz: { sisterGroup: 'predictz_windrawwin', markets: { '1x2': { pick: 'home', probs: { home: 0.62, draw: 0.2, away: 0.18 } } } },
      windrawwin: { sisterGroup: 'predictz_windrawwin', markets: { '1x2': { pick: 'home', probs: { home: 0.6, draw: 0.22, away: 0.18 } } } },
      statarea: { markets: { '1x2': { pick: 'away', probs: { home: 0.3, draw: 0.25, away: 0.45 } } } },
    },
  };
  const market = consensusForMarket(
    match,
    '1x2',
    { '1x2': impliedFromOdds({ home: 2.1, draw: 3.3, away: 3.6 }) },
    { predictz: 1, windrawwin: 1, statarea: 1 },
  );
  assert.equal(market.sources, 2);
  assert.equal(market.sourceVotes, 3);
  assert.equal(market.pick, 'home');
  assert.equal(market.breakdown.length, 3);
});

test('blends source probabilities with configurable weights', () => {
  const blended = blendProbs(
    [
      { pick: 'over', weight: 2, probs: { over: 0.7, under: 0.3 } },
      { pick: 'under', weight: 1, probs: { over: 0.4, under: 0.6 } },
    ],
    ['over', 'under'],
  );
  assert.ok(Math.abs(blended.over - 0.6) < 1e-9);
  assert.ok(Math.abs(blended.under - 0.4) < 1e-9);
  assert.equal(impliedFromDecimal(2), 0.5);
});
