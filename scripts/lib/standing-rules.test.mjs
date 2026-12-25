import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ODDS_CAP,
  allowsDisplayedPick,
  applyStandingRules,
  computeLeagueBaselines,
  hasDocumentedException,
  isUndocumentedOverCap,
  preferredCappedMarket,
  scoreMarketDna,
  isConsensusPick,
} from './standing-rules.mjs';
import { buildFeedCatalog } from './sportybet-book.mjs';
import { isLockCandidate } from './locks.mjs';
import { candidateLegs } from './slip.mjs';
import { customSlipSelections } from './custom-booking.mjs';
import { isNgPick } from './avoid-ng.mjs';
import { isSrlMatch } from './srl.mjs';
import { buildLiteFeeds } from './lite-feeds.mjs';

function form(extra = {}) {
  return {
    source: '365scores',
    played: 10,
    last5: extra.last5 || 'WWDLW',
    last10: extra.last10 || 'WWDLWWDWLW',
    wins5: extra.wins5 ?? 3,
    ppg: extra.ppg ?? 1.9,
    gfPg: extra.gfPg ?? 1.6,
    gaPg: extra.gaPg ?? 1.1,
    ftsRate: extra.ftsRate ?? 0.2,
    csRate: extra.csRate ?? 0.3,
    home: { played: 5, last5: extra.last5 || 'WWDLW', ppg: extra.ppg ?? 1.9, gfPg: extra.gfPg ?? 1.6, gaPg: extra.gaPg ?? 1.1, ftsRate: extra.ftsRate ?? 0.2 },
    away: { played: 5, last5: extra.last5 || 'WWDLW', ppg: extra.ppg ?? 1.9, gfPg: extra.gfPg ?? 1.6, gaPg: extra.gaPg ?? 1.1, ftsRate: extra.ftsRate ?? 0.2 },
  };
}

function market(id, pick, extra = {}) {
  return {
    market: id,
    pick,
    label: extra.label || pick,
    agreement: extra.agreement ?? 0.86,
    sources: extra.sources ?? 7,
    agreeing: extra.agreeing ?? 6,
    blendedPick: extra.blendedPick ?? 0.7,
    sportyOdds: extra.sportyOdds ?? 1.35,
    valueEdge: extra.valueEdge ?? 0.04,
    booking: { eventId: extra.eventId || 'sr:match:cap', marketId: extra.marketId || '1', specifier: extra.specifier ?? null, outcomeId: extra.outcomeId || '1' },
    breakdown: [],
    ...extra,
  };
}

function capMatch(extra = {}) {
  return {
    id: extra.id || 'sr:match:cap',
    home: 'Alpha',
    away: 'Beta',
    league: extra.league || 'Premier League',
    kickoff: '2099-12-26T18:00:00.000Z',
    odds: {
      homeWin: extra.homeWin ?? 1.72,
      draw: 3.6,
      awayWin: 4.8,
      dc1x: extra.dcOdds ?? 1.28,
      dcX2: 1.7,
      dnbHome: 1.38,
      over15: extra.over15 ?? 1.22,
      under35: 1.3,
      over25: extra.over25 ?? 1.8,
      bttsYes: extra.bttsYes ?? 1.75,
      homeOver05: 1.18,
      awayOver05: 1.4,
    },
    formDna: extra.formDna || { available: true, home: form(), away: form({ last5: 'WDWLW', ppg: 1.6, ftsRate: 0.3, gfPg: 1.3 }) },
    xg: extra.xg === undefined ? { home: 1.7, away: 1.2, source: 'footystats' } : extra.xg,
    top: extra.top || market('1x2', 'home', { label: 'Home win', sportyOdds: extra.homeWin ?? 1.72 }),
    markets: extra.markets || {
      '1x2': market('1x2', 'home', { label: 'Home win', sportyOdds: extra.homeWin ?? 1.72 }),
      dc: market('dc', 'dc1x', { label: 'Home or Draw', sportyOdds: extra.dcOdds ?? 1.28, marketId: '10', outcomeId: '9' }),
      dnb: market('dnb', 'home', { label: 'Home DNB', sportyOdds: 1.38, marketId: '11', outcomeId: '4' }),
      ou15: market('ou15', 'over', { label: 'Over 1.5', sportyOdds: extra.over15 ?? 1.22, marketId: '18', outcomeId: '12', specifier: 'total=1.5' }),
      ou25: market('ou25', 'over', { label: 'Over 2.5', sportyOdds: extra.over25 ?? 1.8, marketId: '18', outcomeId: '12' }),
      ou35: market('ou35', 'under', { label: 'Under 3.5', sportyOdds: 1.3, marketId: '18', outcomeId: '13', specifier: 'total=3.5' }),
      btts: market('btts', 'yes', { label: 'BTTS Yes', sportyOdds: extra.bttsYes ?? 1.75, marketId: '29', outcomeId: '74' }),
      homeOu05: market('homeOu05', 'over', { label: 'Home Over 0.5', sportyOdds: 1.18, marketId: '19', outcomeId: '12' }),
      awayOu05: market('awayOu05', 'over', { label: 'Away Over 0.5', sportyOdds: 1.4, marketId: '20', outcomeId: '12' }),
    },
    ...extra,
  };
}

function leaguePool(base) {
  return Array.from({ length: 10 }, (_, index) => capMatch({
    ...base,
    id: `sr:match:lg${index}`,
    league: base.league || 'Premier League',
  }));
}

test('steps a >1.42 top pick down to the best qualifying market at or under 1.42', () => {
  const applied = applyStandingRules(leaguePool({}));
  const match = applied.matches[0];
  const pick = preferredCappedMarket(match);
  assert.ok(pick);
  assert.ok(Number(pick.sportyOdds) <= MAX_ODDS_CAP);
  assert.equal(isUndocumentedOverCap(pick), false);
  assert.notEqual(pick.market, '1x2');
  assert.ok(match.dnaDecision?.reasons?.length);
  assert.ok(match.dnaDecision.steppedDownFrom);
  assert.equal(isConsensusPick(pick), true);
  assert.ok((pick.sources || 0) >= 2);
});

test('keeps a valid consensus pick instead of replacing it with a non-consensus DNA market', () => {
  const match = capMatch({
    homeWin: 1.35,
    top: market('1x2', 'home', { label: 'Home win', sportyOdds: 1.35, sources: 8, agreeing: 7, agreement: 0.88 }),
    markets: {
      '1x2': market('1x2', 'home', { label: 'Home win', sportyOdds: 1.35, sources: 8, agreeing: 7, agreement: 0.88 }),
      dc: market('dc', 'dc1x', { label: 'Home or Draw', sportyOdds: 1.22, sources: 1, agreeing: 1, agreement: 1, marketId: '10', outcomeId: '9' }),
      ou15: market('ou15', 'over', { label: 'Over 1.5', sportyOdds: 1.18, sources: 6, agreeing: 5, agreement: 0.83 }),
    },
  });
  const applied = applyStandingRules(leaguePool(match).map((row, index) => ({ ...match, id: `sr:match:keep${index}` })));
  const pick = preferredCappedMarket(applied.matches[0]);
  assert.equal(pick.market, '1x2');
  assert.equal(pick.pick, 'home');
  assert.ok((pick.sources || 0) >= 2);
});

test('does not book a single-source market as a consensus pick', () => {
  const lonely = capMatch({
    top: market('1x2', 'home', { label: 'Home win', sportyOdds: 1.3, sources: 1, agreeing: 1, agreement: 1 }),
    markets: {
      '1x2': market('1x2', 'home', { label: 'Home win', sportyOdds: 1.3, sources: 1, agreeing: 1, agreement: 1 }),
      dc: market('dc', 'dc1x', { label: 'Home or Draw', sportyOdds: 1.22, sources: 1, agreeing: 1, agreement: 1, marketId: '10', outcomeId: '9' }),
    },
  });
  const applied = applyStandingRules([lonely]);
  assert.equal(preferredCappedMarket(applied.matches[0]), null);
  assert.equal(applied.matches[0].excludeFromSlips, true);
});

test('never silently allows an undocumented >1.42 pick in locks, slips, or booking catalog', () => {
  const applied = applyStandingRules(leaguePool({ dcOdds: 1.55, over15: 1.5, homeWin: 1.9 }));
  const matches = applied.matches.map((match) => ({
    ...match,
    markets: Object.fromEntries(Object.entries(match.markets).map(([id, row]) => [
      id,
      row?.pick ? { ...row, sportyOdds: Math.max(Number(row.sportyOdds) || 1.5, 1.5), oddsException: null } : row,
    ])),
    top: { ...match.top, sportyOdds: 1.9, oddsException: null },
    odds: { ...match.odds, dc1x: 1.55, over15: 1.5, homeWin: 1.9, dnbHome: 1.6, homeOver05: 1.5, under35: 1.5 },
  }));
  const catalog = buildFeedCatalog(matches, { now: new Date('2026-12-23T00:00:00.000Z') });
  for (const [id, feed] of Object.entries(catalog)) {
    const groups = feed?.variants ? Object.values(feed.variants) : [feed];
    for (const group of groups) {
      for (const leg of group?.legs || []) {
        assert.equal(isUndocumentedOverCap({ ...leg, sportyOdds: leg.odds }), false, `${id} leaked ${leg.odds}`);
        assert.equal(isNgPick(leg), false);
        assert.equal(isSrlMatch(leg), false);
      }
    }
  }
  for (const match of matches) {
    const top = preferredCappedMarket(match);
    if (top) assert.equal(isUndocumentedOverCap(top), false);
    assert.equal(isLockCandidate(match) && isUndocumentedOverCap(preferredCappedMarket(match)), false);
  }
  assert.equal(candidateLegs(matches, 'balanced').every((leg) => Number(leg.odds) <= MAX_ODDS_CAP || hasDocumentedException(leg)), true);
});

test('documents a >1.42 exception with structured reasons when strict criteria pass', () => {
  const strong = capMatch({
    homeWin: 1.55,
    dcOdds: 1.5,
    over15: 1.5,
    markets: {
      '1x2': market('1x2', 'home', { label: 'Home win', sportyOdds: 1.55, agreement: 0.9, sources: 8, agreeing: 7 }),
    },
    top: market('1x2', 'home', { label: 'Home win', sportyOdds: 1.55, agreement: 0.9, sources: 8, agreeing: 7 }),
    odds: { homeWin: 1.55, draw: 4.2, awayWin: 6.1, dc1x: 1.5 },
    marketInvestigation: { triggered: true, verdict: 'value', headline: 'Verified Value', reasons: ['Form holds'] },
  });
  const applied = applyStandingRules(leaguePool(strong).map((row, index) => ({ ...strong, id: `sr:match:ex${index}`, league: 'Premier League' })));
  const match = applied.matches[0];
  const pick = preferredCappedMarket(match);
  assert.ok(pick);
  if (Number(pick.sportyOdds) > MAX_ODDS_CAP) {
    assert.equal(pick.oddsException?.isException, true);
    assert.equal(pick.oddsException.cap, 1.42);
    assert.ok(pick.oddsException.headline);
    assert.ok(pick.oddsException.reasons.length >= 3);
    assert.equal(allowsDisplayedPick(pick), true);
  } else {
    assert.ok(Number(pick.sportyOdds) <= MAX_ODDS_CAP);
  }
});

test('Form, xG, and FTS change market eligibility and ranking', () => {
  const healthy = capMatch({
    top: market('ou25', 'over', { label: 'Over 2.5', sportyOdds: 1.4 }),
    markets: {
      ou25: market('ou25', 'over', { label: 'Over 2.5', sportyOdds: 1.4 }),
      ou35: market('ou35', 'under', { label: 'Under 3.5', sportyOdds: 1.28 }),
      dc: market('dc', 'dc1x', { label: 'Home or Draw', sportyOdds: 1.3, marketId: '10', outcomeId: '9' }),
    },
    xg: { home: 2.1, away: 1.6, source: 'footystats' },
    formDna: { available: true, home: form({ gfPg: 2.2, ftsRate: 0.1 }), away: form({ gfPg: 1.8, ftsRate: 0.1 }) },
  });
  const cold = capMatch({
    id: 'sr:match:cold',
    top: market('ou25', 'over', { label: 'Over 2.5', sportyOdds: 1.4 }),
    markets: {
      ou25: market('ou25', 'over', { label: 'Over 2.5', sportyOdds: 1.4 }),
      ou35: market('ou35', 'under', { label: 'Under 3.5', sportyOdds: 1.28 }),
      dc: market('dc', 'dc1x', { label: 'Home or Draw', sportyOdds: 1.3, marketId: '10', outcomeId: '9' }),
    },
    xg: { home: 0.6, away: 0.5, source: 'footystats' },
    formDna: {
      available: true,
      home: form({ last5: 'LLDLD', ppg: 0.4, gfPg: 0.5, ftsRate: 0.7, wins5: 0 }),
      away: form({ last5: 'LDLDL', ppg: 0.5, gfPg: 0.6, ftsRate: 0.6, wins5: 0 }),
    },
  });
  const baselines = computeLeagueBaselines(leaguePool({
    xg: { home: 1.4, away: 1.2, source: 'footystats' },
    formDna: { available: true, home: form({ gfPg: 1.4, ftsRate: 0.25 }), away: form({ gfPg: 1.3, ftsRate: 0.25 }) },
  }));
  const overHealthy = scoreMarketDna(healthy, healthy.markets.ou25, baselines);
  const overCold = scoreMarketDna(cold, cold.markets.ou25, baselines);
  assert.ok(overHealthy.score > overCold.score);
  assert.equal(overCold.contradicts, true);
  const appliedCold = applyStandingRules([cold, ...leaguePool({})], { baselines });
  const chosen = preferredCappedMarket(appliedCold.matches[0]);
  assert.ok(chosen);
  assert.notEqual(`${chosen.market}:${chosen.pick}`, 'ou25:over');
});

test('goal markets compute league-relative xG, form, and FTS comparisons', () => {
  const applied = applyStandingRules(leaguePool({
    top: market('ou25', 'over', { label: 'Over 2.5', sportyOdds: 1.4 }),
    markets: {
      ou25: market('ou25', 'over', { label: 'Over 2.5', sportyOdds: 1.4 }),
      ou15: market('ou15', 'over', { label: 'Over 1.5', sportyOdds: 1.22 }),
    },
  }));
  const match = applied.matches[0];
  const baseline = applied.leagueBaselines['Premier League'];
  assert.ok(baseline);
  assert.ok(baseline.sample >= 8);
  assert.ok(baseline.avgXg != null);
  assert.ok(baseline.avgFtsRate != null);
  assert.ok(baseline.avgFormPpg != null);
  const benchmark = match.leagueGoalBenchmark;
  assert.equal(benchmark.league, 'Premier League');
  assert.ok(benchmark.matchXg != null);
  assert.ok(benchmark.leagueAvgXg != null);
  assert.ok(benchmark.matchFts != null);
  assert.ok(benchmark.leagueAvgFts != null);
  assert.ok(benchmark.matchForm != null);
  assert.ok(benchmark.leagueAvgForm != null);
  assert.ok(match.markets.ou25.leagueGoalBenchmark);
});

test('small-sample leagues do not invent xG or FTS baselines', () => {
  const tiny = [capMatch({ league: 'Tiny Cup', xg: null, formDna: { available: false, home: { played: 0 }, away: { played: 0 } } })];
  const baselines = computeLeagueBaselines(tiny);
  assert.equal(baselines['Tiny Cup'].sufficient, false);
  assert.equal(baselines['Tiny Cup'].avgXg, null);
  assert.match(baselines['Tiny Cup'].note, /Small sample|verified/i);
});

test('preserves 0 SRL and 0 NG while applying the 1.42 cap', () => {
  const srl = capMatch({ id: 'srl', home: 'Arsenal SRL', away: 'Chelsea SRL', league: 'Simulated Reality League' });
  const ng = capMatch({
    id: 'sr:match:ng',
    top: market('btts', 'no', { label: 'BTTS No', sportyOdds: 1.3, marketId: '29', outcomeId: '76' }),
    markets: {
      btts: market('btts', 'no', { label: 'BTTS No', sportyOdds: 1.3, marketId: '29', outcomeId: '76' }),
      dc: market('dc', 'dc1x', { label: 'Home or Draw', sportyOdds: 1.28, marketId: '10', outcomeId: '9' }),
    },
  });
  const applied = applyStandingRules([srl, ng, ...leaguePool({})]);
  assert.equal(applied.matches.some((match) => isSrlMatch(match)), false);
  for (const match of applied.matches) {
    assert.equal(isNgPick(match.top), false);
    if (match.markets.btts?.pick) assert.notEqual(match.markets.btts.pick, 'no');
  }
});

test('lite feeds record the new standing-rule metadata and hide undocumented >1.42 legs', () => {
  const applied = applyStandingRules(leaguePool({}));
  const match = applied.matches[0];
  const { feeds } = buildLiteFeeds({
    fetchedAt: '2026-12-23T12:00:00.000Z',
    registeredSources: 10,
    liveSources: 8,
    matches: applied.matches,
    bookedFeeds: {
      full: {
        variants: {
          market: {
            code: 'FULL1',
            legs: [
              { matchId: match.id, home: match.home, away: match.away, market: match.top.market, pick: match.top.pick, label: match.top.label, odds: match.top.sportyOdds, oddsException: match.top.oddsException || null },
              { matchId: match.id, home: match.home, away: match.away, market: '1x2', pick: 'home', label: 'Home win', odds: 1.72 },
            ],
          },
        },
      },
    },
  });
  assert.equal(feeds.rules.maxOdds, 1.42);
  assert.equal(feeds.rules.exceptionsRequireReasons, true);
  assert.equal(feeds.rules.formXgFtsCore, true);
  assert.equal(feeds.rules.leagueGoalBenchmarks, true);
  assert.equal(feeds.fullModes.market.legs.every((leg) => Number(leg.odds) <= 1.42 || leg.oddsException?.isException), true);
});

test('custom slips reject undocumented >1.42 legs', () => {
  assert.throws(
    () => customSlipSelections([{
      id: 'sr:match:1',
      matchId: 'sr:match:1',
      home: 'Alpha',
      away: 'Beta',
      league: 'Premier League',
      odds: 1.7,
      market: '1x2',
      pick: 'home',
      label: 'Home win',
      booking: { eventId: 'sr:match:1', marketId: '1', specifier: null, outcomeId: '1' },
    }]),
    /1\.42/,
  );
});
