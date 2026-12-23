import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMarkets } from '../adapters/sportybet.mjs';
import { MARKETS, bookingSelection, pickWins } from './markets.mjs';
import { calibrateLambda, deriveMarketsFromInputs, enrichSourceMarkets, pOverLine } from './poisson.mjs';
import { consensusForMarket, enrichMatchSources } from './consensus.mjs';
import { buildFeedCatalog, selectFeedLegs } from './sportybet-book.mjs';
import { mapPick } from './picks.mjs';

test('parses expanded SportyBet markets by specifier and outcome id', () => {
  const row = { odds: {}, markets: {}, implied: {}, outcomeIds: {}, selections: {} };
  applyMarkets(row, [
    { id: '1', outcomes: [{ id: '1', desc: 'Home', odds: '2.10' }, { id: '2', desc: 'Draw', odds: '3.20' }, { id: '3', desc: 'Away', odds: '3.40' }] },
    { id: '18', specifier: 'total=1.5', outcomes: [{ id: '12', desc: 'Over 1.5', odds: '1.25' }, { id: '13', desc: 'Under 1.5', odds: '3.80' }] },
    { id: '18', specifier: 'total=2.5', outcomes: [{ id: '12', desc: 'Over 2.5', odds: '1.90' }, { id: '13', desc: 'Under 2.5', odds: '1.95' }] },
    { id: '18', specifier: 'total=3.5', outcomes: [{ id: '12', desc: 'Over 3.5', odds: '3.10' }, { id: '13', desc: 'Under 3.5', odds: '1.35' }] },
    { id: '11', outcomes: [{ id: '4', desc: 'Home', odds: '1.55' }, { id: '5', desc: 'Away', odds: '2.35' }] },
    { id: '60', outcomes: [{ id: '1', desc: 'Home', odds: '2.70' }, { id: '2', desc: 'Draw', odds: '2.20' }, { id: '3', desc: 'Away', odds: '3.40' }] },
    { id: '19', specifier: 'total=0.5', outcomes: [{ id: '12', desc: 'Over 0.5', odds: '1.22' }, { id: '13', desc: 'Under 0.5', odds: '4.00' }] },
    { id: '547', specifier: 'total=2.5', outcomes: [{ id: '1724', desc: 'Home/Draw & Under 2.5', odds: '2.40' }, { id: '1727', desc: 'Home/Draw & Over 2.5', odds: '2.10' }] },
  ]);
  assert.equal(row.odds.over15, 1.25);
  assert.equal(row.odds.over25, 1.9);
  assert.equal(row.odds.under35, 1.35);
  assert.equal(row.odds.dnbHome, 1.55);
  assert.equal(row.odds.htHome, 2.7);
  assert.equal(row.odds.homeOver05, 1.22);
  assert.equal(row.selections.ou15.specifier, 'total=1.5');
  assert.equal(row.selections.dnb.outcomes.home.outcomeId, '4');
  assert.equal(row.markets.ou15.pick, 'over');
});

test('derives DNB, DC, Poisson totals, and combo markets from 1X2 / O/U / BTTS', () => {
  const derived = deriveMarketsFromInputs({
    oneXtwo: { home: 0.52, draw: 0.26, away: 0.22 },
    pOver25: 0.55,
    pBtts: 0.58,
  });
  assert.ok(derived.markets.dnb.probs.home > derived.markets.dnb.probs.away);
  assert.ok(derived.markets.dc.probs.dc1x > 0.7);
  assert.ok(derived.markets.ou15.probs.over > derived.markets.ou25.probs.over);
  assert.ok(derived.markets.ou35.probs.under > derived.markets.ou25.probs.under);
  assert.ok(derived.markets.homeOu05.probs.over > 0.5);
  assert.ok(derived.lambdas.lambdaHome > 0.5);
  const calibrated = calibrateLambda(0.5);
  assert.ok(Math.abs(pOverLine(calibrated, 2.5) - 0.5) < 0.02);
});

test('enriches a 1X2-only source with derived expanded markets', () => {
  const enriched = enrichSourceMarkets({
    markets: { '1x2': { pick: 'home', probability: 0.58, probs: { home: 0.58, draw: 0.24, away: 0.18 } } },
  });
  assert.equal(enriched.markets.dnb.pick, 'home');
  assert.equal(enriched.markets.dc.pick, 'dc1x');
  assert.ok(enriched.markets.ou15.pick);
});

test('builds consensus for derived draw-no-bet markets', () => {
  const match = enrichMatchSources({
    id: 'sr:match:1',
    odds: { homeWin: 1.8, draw: 3.6, awayWin: 4.4, dnbHome: 1.4, dnbAway: 2.8 },
    sources: {
      statarea: { markets: { '1x2': { pick: 'home', probs: { home: 0.55, draw: 0.25, away: 0.2 } } } },
      zulubet: { markets: { '1x2': { pick: 'home', probs: { home: 0.52, draw: 0.27, away: 0.21 } } } },
    },
  });
  const market = consensusForMarket(match, 'dnb', {}, { statarea: 1, zulubet: 1 });
  assert.equal(market.pick, 'home');
  assert.equal(market.sources, 2);
  assert.equal(market.breakdown.length, 2);
  assert.equal(market.breakdown[0].pick, 'home');
  assert.ok(market.breakdown[0].probability > 0.5);
  assert.ok(market.breakdown.every((row) => row.derived));
  assert.ok(market.booking.eventId === 'sr:match:1');
  assert.equal(market.booking.marketId, '11');
  assert.equal(market.booking.outcomeId, '4');

  for (const marketId of ['ou15', 'ou35', 'ht1x2', 'homeOu05', 'combo1x2Btts']) {
    const derived = consensusForMarket(match, marketId, {}, { statarea: 1, zulubet: 1 });
    assert.ok(derived.sources >= 2, marketId);
    assert.equal(derived.breakdown.length, derived.sourceVotes, marketId);
    assert.ok(derived.breakdown.every((row) => row.pick && row.probability != null), marketId);
  }
});

test('maps native expanded picks and grades team totals', () => {
  assert.deepEqual(mapPick('Over 1.5'), { market: 'ou15', pick: 'over' });
  assert.deepEqual(mapPick('Under 3.5'), { market: 'ou35', pick: 'under' });
  assert.deepEqual(mapPick('Home or Draw'), { market: 'dc', pick: 'dc1x' });
  assert.equal(pickWins('dnb', 'home', { home: 1, away: 1 }), null);
  assert.equal(pickWins('homeOu15', 'over', { home: 2, away: 0 }), true);
  assert.equal(pickWins('ou35', 'under', { home: 2, away: 1 }), true);
  assert.equal(MARKETS.comboDcOu25.sporty.specifier, 'total=2.5');
});

test('builds bookable feed legs from consensus matches', () => {
  const matches = [
    bookedMatch('sr:match:10', 'Alpha', 0.86, 5, 0.04),
    bookedMatch('sr:match:11', 'Beta', 0.8, 4, 0.03),
  ];
  const legs = selectFeedLegs(matches, { id: 'market-1x2', market: '1x2' });
  assert.equal(legs.length, 2);
  assert.equal(legs[0].eventId, 'sr:match:10');
  const catalog = buildFeedCatalog(matches, { now: new Date('2026-12-22T12:00:00.000Z') });
  assert.ok(catalog['market-1x2'].legs.length >= 1);
  assert.equal(bookingSelection(matches[0], '1x2', 'home').outcomeId, '1');
});

function bookedMatch(id, home, agreement, sources, edge) {
  return {
    id,
    home,
    away: 'Away',
    league: 'Test',
    kickoff: '2026-12-22T18:00:00.000Z',
    odds: { homeWin: 1.7, draw: 3.6, awayWin: 4.8 },
    top: {
      market: '1x2',
      pick: 'home',
      label: 'Home win',
      agreement,
      sources,
      agreeing: sources - 1,
      sportyOdds: 1.7,
      valueEdge: edge,
      booking: { eventId: id, marketId: '1', specifier: null, outcomeId: '1' },
    },
    markets: {
      '1x2': {
        market: '1x2',
        pick: 'home',
        label: 'Home win',
        agreement,
        sources,
        sportyOdds: 1.7,
        valueEdge: edge,
        booking: { eventId: id, marketId: '1', specifier: null, outcomeId: '1' },
      },
    },
  };
}
