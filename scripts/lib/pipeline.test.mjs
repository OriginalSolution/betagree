import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureSimilarity, normalizeTeam, teamSimilarity, withinKickoffWindow } from './normalize.mjs';
import { matchFixture } from './match.mjs';
import { attachDcAlternative, blendProbs, consensusForMarket, fairImpliedProbs, valueEdge } from './consensus.mjs';
import { impliedFromDecimal, impliedFromOdds, vig1x2 } from './odds.mjs';
import { selectTopLocks } from './locks.mjs';
import { gradeMarketPick } from './results.mjs';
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

test('does not match women or youth sides onto senior fixtures', () => {
  const senior = { home: 'Trabzonspor', away: 'Kayseri', kickoff: '2026-12-23T10:00:00.000Z' };
  const women = { home: 'Trabzonspor W', away: 'Kayseri Kadin W', kickoff: '2026-12-23T10:00:00.000Z', id: 'women' };
  const youth = { home: 'Fenerbahce U19', away: 'Goztepe U19', kickoff: '2026-12-23T11:00:00.000Z', id: 'youth' };
  assert.equal(matchFixture(senior, [women]), null);
  assert.equal(matchFixture({ home: 'Fenerbahce', away: 'Goztepe', kickoff: youth.kickoff }, [youth]), null);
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
  assert.ok(adapters.length >= 170);
  assert.ok(ids.includes('footballpredict_com'));
  assert.ok(ids.includes('futbolniprognozi_ai'));
  assert.ok(ids.includes('betexplorer_streaks'));
  assert.ok(ids.includes('betking'));
  assert.ok(ids.includes('betmines'));
  assert.ok(adapters.some((adapter) => adapter.sisterGroup === 'football_predictions_ai_network'));
  assert.ok(adapters.some((adapter) => adapter.sisterGroup === 'tipsrow_soccerpredictions'));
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

test('prices value edge from vig-free fair probabilities rather than raw 1/odds', () => {
  const odds = { homeWin: 2.1, draw: 3.6, awayWin: 3.4 };
  const fair = fairImpliedProbs(odds);
  const raw = 1 / 2.1;
  assert.ok(fair['1x2'].home < raw);
  const match = {
    odds,
    sources: {
      statarea: { markets: { '1x2': { pick: 'home', probs: { home: 0.5, draw: 0.27, away: 0.23 } } } },
      zulubet: { markets: { '1x2': { pick: 'home', probs: { home: 0.48, draw: 0.28, away: 0.24 } } } },
    },
  };
  const market = consensusForMarket(match, '1x2', { '1x2': { home: raw, draw: 1 / 3.6, away: 1 / 3.4 } });
  assert.equal(market.sportyImplied, Math.round(fair['1x2'].home * 10000) / 10000);
  assert.ok(Math.abs(market.valueEdge - (market.blended.home - fair['1x2'].home)) < 0.0002);
});

test('keeps negative-edge chalk and thin coverage out of Top Consensus Locks', () => {
  const today = '2026-11-1';
  const localDay = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  const kickoff = '2026-12-02T18:00:00.000Z';
  const locks = selectTopLocks([
    lockMatch('mansfield', 'Mansfield Town', 0.76, 17, -0.0278, kickoff),
    lockMatch('thin', 'Thin', 0.9, 2, 0.04, kickoff),
    lockMatch('solid', 'Solid', 0.8, 6, 0.03, kickoff),
    lockMatch('value', 'Value', 0.7, 5, 0.05, kickoff),
    { ...lockMatch('vig', 'Vig', 0.88, 8, 0.04, kickoff), highVig: true },
  ], { today: localDay(new Date(kickoff)), localDay });
  assert.deepEqual(locks.map((row) => row.id), ['value', 'solid']);
  assert.ok(!locks.some((row) => row.id === 'mansfield' || row.id === 'thin' || row.id === 'vig'));
});

test('falls back to two-source locks when the slate has no 3-source coverage', () => {
  const localDay = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  const kickoff = '2026-12-02T18:00:00.000Z';
  const locks = selectTopLocks([
    lockMatch('a', 'A', 0.8, 2, 0.02, kickoff),
    lockMatch('b', 'B', 0.7, 2, 0.01, kickoff),
  ], { today: localDay(new Date(kickoff)), localDay });
  assert.equal(locks.length, 2);
});

test('exposes a Double Chance alternative and grades it from the score', () => {
  const match = attachDcAlternative({
    home: 'Mansfield Town',
    away: 'Leyton Orient London',
    odds: { homeWin: 2.1, draw: 3.6, awayWin: 3.4, dc1x: 1.32, dcX2: 1.7 },
    fair1x2: vig1x2({ homeWin: 2.1, draw: 3.6, awayWin: 3.4 }).fair,
    markets: { '1x2': { blended: { home: 0.43, draw: 0.3, away: 0.27 } } },
    top: { market: '1x2', pick: 'home', agreement: 0.76, blendedPick: 0.43, sources: 17 },
  });
  assert.equal(match.dcAlternative.pick, 'dc1x');
  assert.equal(match.dcAlternative.odds, 1.32);
  assert.equal(gradeMarketPick('dc', 'dc1x', { home: 1, away: 1 }).won, true);
  assert.equal(gradeMarketPick('dc', 'dc1x', { home: 0, away: 1 }).won, false);
});

function lockMatch(id, home, agreement, sources, valueEdge, kickoff) {
  return {
    id,
    home,
    away: 'Away',
    kickoff,
    top: { market: '1x2', pick: 'home', agreement, sources, agreeing: Math.max(1, Math.round((agreement || 0) * (sources || 0))), valueEdge, sportyOdds: 1.35 },
  };
}
