import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMarketInvestigation,
  highOddsTrigger,
  investigateMatch,
  isHighOddsTrap,
  shouldInvestigateHighOdds,
} from './high-odds-investigator.mjs';
import { buildFeedCatalog, selectFeedLegs, selectMarketVariantLegs } from './sportybet-book.mjs';
import { isLockCandidate } from './locks.mjs';
import { candidateLegs } from './slip.mjs';

function form(partial = {}) {
  return {
    source: '365scores',
    played: 10,
    last5: 'WWWDW',
    last10: 'WWWDWWDLWW',
    wins5: 4,
    draws5: 1,
    losses5: 0,
    wins10: 7,
    ppg: 2.2,
    gfPg: 1.8,
    gaPg: 0.8,
    ftsCount: 1,
    ftsRate: 0.1,
    csCount: 4,
    csRate: 0.4,
    home: { played: 5, last5: 'WWWDW', ppg: 2.4, gfPg: 2, gaPg: 0.6, ftsCount: 0, ftsRate: 0, csCount: 3, csRate: 0.6 },
    away: { played: 5, last5: 'WDLWW', ppg: 1.8, gfPg: 1.4, gaPg: 1, ftsCount: 1, ftsRate: 0.2, csCount: 1, csRate: 0.2 },
    sample: [{ kickoff: '2026-12-20T15:00:00.000Z' }],
    ...partial,
  };
}

function news(partial = {}) {
  return {
    out: [],
    doubtful: [],
    suspended: [],
    missingDefenders: 0,
    missingAttackers: 0,
    topScorerOut: false,
    xiStatus: 'confirmed',
    rotation: { core: 10, kept: 9, rested: 1, ratio: 0.9 },
    ...partial,
  };
}

function card(partial = {}) {
  return {
    id: 'sr:match:99',
    home: 'Alpha FC',
    away: 'Beta United',
    league: 'Premier League',
    kickoff: '2026-12-26T18:00:00.000Z',
    odds: { homeWin: 2.45, draw: 3.3, awayWin: 2.9, dc1x: 1.4, over25: 1.9, under25: 1.9, bttsYes: 1.8, bttsNo: 1.95 },
    top: {
      market: '1x2',
      pick: 'home',
      label: 'Home win',
      agreement: 0.78,
      sources: 6,
      agreeing: 5,
      blendedPick: 0.58,
      sportyImplied: 0.41,
      sportyOdds: 2.45,
      valueEdge: 0.17,
      booking: { eventId: 'sr:match:99', marketId: '1', specifier: null, outcomeId: '1' },
    },
    markets: {
      '1x2': {
        market: '1x2',
        pick: 'home',
        label: 'Home win',
        agreement: 0.78,
        sources: 6,
        agreeing: 5,
        blendedPick: 0.58,
        sportyImplied: 0.41,
        sportyOdds: 2.45,
        valueEdge: 0.17,
        booking: { eventId: 'sr:match:99', marketId: '1', specifier: null, outcomeId: '1' },
      },
    },
    teamNews: { available: true, cup: false, sources: ['365scores'], home: news(), away: news() },
    formDna: { available: true, cup: false, home: form(), away: form({ last5: 'WDWLW', wins5: 3, ftsRate: 0.2, ppg: 1.8 }) },
    steam: { confirmed: false, status: 'steady', deltaOdds: 0, impliedShift: 0 },
    ...partial,
  };
}

test('triggers on high odds, sharp consensus gap, priced favorites, and steam against the pick', () => {
  assert.equal(shouldInvestigateHighOdds(card()), true);
  assert.equal(highOddsTrigger(card({ top: { ...card().top, sportyOdds: 2.05, blendedPick: 0.5 }, markets: { '1x2': { ...card().markets['1x2'], sportyOdds: 2.05, blendedPick: 0.5 } } })).triggered, false);

  const gap = card({
    top: { ...card().top, sportyOdds: 1.96, blendedPick: 0.7, sportyImplied: 0.51 },
    markets: { '1x2': { ...card().markets['1x2'], sportyOdds: 1.96, blendedPick: 0.7, sportyImplied: 0.51 } },
  });
  assert.ok(highOddsTrigger(gap).reasons.includes('consensus_gap'));
  assert.ok(highOddsTrigger(gap).reasons.includes('priced_favorite'));

  const steamed = card({
    top: { ...card().top, sportyOdds: 1.7, blendedPick: 0.55 },
    markets: { '1x2': { ...card().markets['1x2'], sportyOdds: 1.7, blendedPick: 0.55 } },
    steam: { confirmed: false, status: 'steady', deltaOdds: 0.12, impliedShift: -0.03 },
  });
  assert.deepEqual(highOddsTrigger(steamed).reasons, ['odds_drift']);

  assert.equal(shouldInvestigateHighOdds(card({ league: 'England SRL', home: 'Alpha SRL' })), false);
});

test('classifies injury traps, mixed caution, and clean verified value', () => {
  const trap = investigateMatch(card({
    teamNews: {
      available: true,
      sources: ['365scores', 'sportsgambler'],
      home: news({
        out: [
          { name: 'Keepa', position: 'Goalkeeper' },
          { name: 'Striker', position: 'Forward' },
          { name: 'Captain', position: 'Defender', reason: 'Captain suspended' },
        ],
        missingDefenders: 2,
        missingAttackers: 1,
        topScorerOut: true,
      }),
      away: news(),
    },
  }));
  assert.equal(trap.verdict, 'trap');
  assert.equal(trap.driver, 'injuries');
  assert.match(trap.headline, /Market Trap/);
  assert.ok(trap.reasons.length >= 2);
  assert.ok(trap.sourcesChecked.includes('SportyBet'));

  const caution = investigateMatch(card({
    formDna: {
      available: true,
      home: form({ last5: 'LDLWD', wins5: 1, ppg: 0.8, ftsRate: 0.5, ftsCount: 5 }),
      away: form(),
    },
  }));
  assert.equal(caution.verdict, 'caution');

  const value = investigateMatch(card());
  assert.equal(value.verdict, 'value');
  assert.equal(value.driver, 'clean_value');
  assert.match(value.headline, /Clean Value/);
  assert.match(value.oddsSummary, /Odds 2.45/);
});

test('excludes confirmed market traps from Safe, Confidence, locks, and SportyBet booking pools', () => {
  const trapMatch = applyMarketInvestigation(card({ id: 'sr:match:trap' }), investigateMatch(card({
    id: 'sr:match:trap',
    teamNews: {
      available: true,
      sources: ['365scores'],
      home: news({
        out: [
          { name: 'Keepa', position: 'Goalkeeper' },
          { name: 'Striker', position: 'Forward' },
          { name: 'Back', position: 'Defender' },
        ],
        missingDefenders: 2,
        topScorerOut: true,
      }),
      away: news(),
    },
  })));
  const clean = applyMarketInvestigation(card({
    id: 'sr:match:clean',
    kickoff: '2099-12-26T18:00:00.000Z',
    top: { ...card().top, sportyOdds: 1.35, booking: { eventId: 'sr:match:clean', marketId: '1', specifier: null, outcomeId: '1' } },
    markets: { '1x2': { ...card().markets['1x2'], sportyOdds: 1.35, booking: { eventId: 'sr:match:clean', marketId: '1', specifier: null, outcomeId: '1' } } },
  }), investigateMatch(card({ id: 'sr:match:clean' })));

  assert.equal(isHighOddsTrap(trapMatch), true);
  assert.equal(trapMatch.excludeFromSlips, true);
  assert.equal(isLockCandidate({ ...trapMatch, kickoff: '2099-01-01T00:00:00.000Z', trap: { alert: false }, chaos: { high: false } }), false);

  const catalog = buildFeedCatalog([
    { ...trapMatch, kickoff: '2026-12-26T18:00:00.000Z' },
    { ...clean, kickoff: '2026-12-26T18:00:00.000Z' },
  ], { now: new Date('2026-12-26T00:00:00.000Z') });
  const safeIds = (catalog.full.variants.safe.legs || []).map((leg) => leg.matchId);
  const confidenceIds = (catalog.full.variants.confidence.legs || []).map((leg) => leg.matchId);
  const marketIds = (catalog.full.legs || []).map((leg) => leg.matchId);
  assert.ok(!safeIds.includes('sr:match:trap'));
  assert.ok(!confidenceIds.includes('sr:match:trap'));
  assert.ok(!marketIds.includes('sr:match:trap'));
  assert.ok(confidenceIds.includes('sr:match:clean') || marketIds.includes('sr:match:clean'));

  const valueLegs = selectFeedLegs([trapMatch, clean], { id: 'value' });
  assert.ok(!valueLegs.some((leg) => leg.matchId === 'sr:match:trap'));

  const safeSlip = candidateLegs([trapMatch, clean], 'safe');
  assert.ok(!safeSlip.some((leg) => leg.matchId === 'sr:match:trap'));

  const confidence = selectMarketVariantLegs([trapMatch, clean], { id: 'full' }, 'confidence', { now: new Date('2026-12-23T00:00:00.000Z') });
  assert.ok(!confidence.some((leg) => leg.matchId === 'sr:match:trap'));
});
