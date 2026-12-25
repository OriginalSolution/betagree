import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_1X2_VIG_PCT, applyVigGate, vig1x2 } from './odds.mjs';
import { parseDoubleChanceMarket, applyMarkets } from '../adapters/sportybet.mjs';
import {
  applyPricingEdge,
  classifyPricingEdge,
  normalizePricingEdgeFeed,
  selectionsAgree,
  selectionsOppose,
} from './pricing-edge.mjs';
import { buildSlip, candidateLegs } from './slip.mjs';

test('computes 1X2 vig and flags markets above 9.5%', () => {
  const sharp = vig1x2({ homeWin: 2.1, draw: 3.4, awayWin: 3.6 });
  assert.ok(sharp.vigPct != null);
  assert.ok(sharp.vigPct < MAX_1X2_VIG_PCT);
  assert.equal(sharp.highVig, false);
  assert.ok(Math.abs((sharp.fair.home + sharp.fair.draw + sharp.fair.away) - 1) < 1e-9);
  assert.ok(Math.abs(sharp.fairDc.dc1x - (sharp.fair.home + sharp.fair.draw)) < 1e-9);

  const trap = vig1x2({ homeWin: 1.7, draw: 3.1, awayWin: 3.4 });
  const overround = (1 / 1.7 + 1 / 3.1 + 1 / 3.4 - 1) * 100;
  assert.equal(trap.vigPct, Math.round(overround * 100) / 100);
  assert.equal(trap.highVig, trap.vigPct > 9.5);

  const gated = applyVigGate({ odds: { homeWin: 1.55, draw: 3.2, awayWin: 4.1 } });
  assert.equal(gated.highVig, gated.vig1x2Pct > 9.5);
  assert.equal(vig1x2({ homeWin: 2.0, draw: 3.5 }).vigPct, null);
});

test('parses SportyBet Double Chance market 10 by outcome id and description', () => {
  const byId = parseDoubleChanceMarket({
    id: '10',
    outcomes: [
      { id: '9', desc: 'Home or Draw', odds: '1.24', probability: '0.75' },
      { id: '10', desc: 'Home or Away', odds: '1.18', probability: '0.80' },
      { id: '11', desc: 'Draw or Away', odds: '1.92', probability: '0.48' },
    ],
  });
  assert.equal(byId.dc1x.odds, 1.24);
  assert.equal(byId.dc12.odds, 1.18);
  assert.equal(byId.dcX2.odds, 1.92);
  assert.equal(byId.dc1x.outcomeId, '9');
  assert.equal(byId.dcX2.outcomeId, '11');

  const byDesc = parseDoubleChanceMarket({
    id: '10',
    outcomes: [
      { id: 'x', desc: '1X', odds: '1.40' },
      { id: 'y', desc: '12', odds: '1.22' },
      { id: 'z', desc: 'X2', odds: '2.05' },
    ],
  });
  assert.equal(byDesc.dc1x.odds, 1.4);
  assert.equal(byDesc.dc12.odds, 1.22);
  assert.equal(byDesc.dcX2.odds, 2.05);

  const row = { odds: {}, implied: {}, markets: {}, outcomeIds: {} };
  applyMarkets(row, [
    { id: '1', outcomes: [
      { id: '1', desc: 'Home', odds: '1.80' },
      { id: '2', desc: 'Draw', odds: '3.50' },
      { id: '3', desc: 'Away', odds: '4.20' },
    ] },
    { id: '10', outcomes: [
      { id: '9', desc: 'Home or Draw', odds: '1.20' },
      { id: '10', desc: 'Home or Away', odds: '1.15' },
      { id: '11', desc: 'Draw or Away', odds: '1.85' },
    ] },
  ]);
  assert.equal(row.odds.dc1x, 1.2);
  assert.equal(row.odds.dcX2, 1.85);
  assert.equal(row.outcomeIds.dc12, '10');
  assert.ok(row.vig1x2Pct != null);
  assert.equal(row.highVig, row.vig1x2Pct > 9.5);
});

test('classifies Counter-Edge, Vetoed, Confirmed, Cup Rotation, and BetKings', () => {
  const feed = normalizePricingEdgeFeed({
    date: '2026-12-22',
    stage: 'STAGE_2',
    legs: [
      { eventId: 'confirm', home: 'Alpha', away: 'Beta', match: 'Alpha v Beta', selection: '1X', selectionLabel: 'Alpha 1X', odds: 1.3, status: 'APPROVED', rules: ['FTS_OPPONENT_DC'], fairImpliedProb: 0.74, vig1x2Pct: 4.2 },
      { eventId: 'counter', home: 'Gamma', away: 'Delta', match: 'Gamma v Delta', selection: 'X2', selectionLabel: 'Delta X2', odds: 1.9, status: 'APPROVED', rules: ['H2H_DC_MISMATCH'] },
      { eventId: 'veto', home: 'Eps', away: 'Zeta', match: 'Eps v Zeta', selection: '1', selectionLabel: 'Eps Win', odds: 1.7, status: 'VETOED', vetoReasons: ['KEY_INJURY_CRISIS: two CBs out'] },
      { eventId: 'cup', home: 'Barnet FC', away: 'Leicester', match: 'Barnet FC v Leicester', selection: 'O2.5', selectionLabel: 'O2.5', odds: 1.54, status: 'APPROVED', rules: ['RULE_CUP_ROTATION_GOALS'], tags: ['RULE_CUP_ROTATION_GOALS'] },
    ],
    pivots: [
      { eventId: 'cup', match: 'Barnet FC v Leicester', home: 'Barnet FC', away: 'Leicester', selection: 'O2.5', odds: 1.54, triggerFlags: ['YOUTH_OR_HEAVY_ROTATION'] },
    ],
  });

  const confirm = classifyPricingEdge(card('confirm', 'Alpha', 'Beta', '1x2', 'home', 5, 0.8), feed);
  assert.equal(confirm.flags.confirmed, true);
  assert.equal(confirm.flags.betKings, true);
  assert.equal(confirm.excludeFromSlips, false);

  const counter = classifyPricingEdge(card('counter', 'Gamma', 'Delta', '1x2', 'home', 4, 0.75), feed);
  assert.equal(counter.flags.counter, true);
  assert.equal(counter.signal, 'counter');
  assert.equal(counter.excludeFromSlips, true);
  assert.equal(counter.excludeFromLocks, false);
  assert.match(counter.note, /Delta X2/);

  const vetoed = classifyPricingEdge(card('veto', 'Eps', 'Zeta', '1x2', 'home', 4, 0.8), feed);
  assert.equal(vetoed.flags.vetoed, true);
  assert.equal(vetoed.excludeFromLocks, true);
  assert.equal(vetoed.excludeFromSlips, true);

  const cup = classifyPricingEdge(card('cup', 'Barnet FC', 'Leicester', '1x2', 'away', 6, 0.7), feed);
  assert.equal(cup.flags.cupRotation, true);
  assert.equal(cup.excludeFromLocks, true);
  assert.equal(cup.excludeFromSlips, true);
  assert.match(cup.note, /O2.5/);

  const cupOver = classifyPricingEdge(card('cup', 'Barnet FC', 'Leicester', 'ou25', 'over', 6, 0.7), feed);
  assert.equal(cupOver.flags.cupRotation, true);
  assert.equal(cupOver.flags.confirmed, true);
  assert.equal(cupOver.flags.betKings, true);
  assert.equal(cupOver.excludeFromLocks, false);

  assert.equal(selectionsAgree('1', '1X'), true);
  assert.equal(selectionsOppose('1', 'X2'), true);
  assert.equal(selectionsOppose('O2.5', 'U2.5'), true);
});

test('excludes high-vig, Counter-Edge, Vetoed, and cup-rotation side picks from slips', () => {
  const feed = normalizePricingEdgeFeed({
    date: '2026-12-22',
    legs: [
      { eventId: 'ok', home: 'A', away: 'B', match: 'A v B', selection: '1', selectionLabel: 'A Win', odds: 1.4, status: 'APPROVED', rules: ['SHARP_FORM_DC'] },
      { eventId: 'counter', home: 'C', away: 'D', match: 'C v D', selection: 'X2', selectionLabel: 'D X2', odds: 1.8, status: 'APPROVED' },
      { eventId: 'veto', home: 'E', away: 'F', match: 'E v F', selection: '1', selectionLabel: 'E Win', odds: 1.5, status: 'VETOED', vetoReasons: ['LOW_MOTIVATION_CUP'] },
      { eventId: 'cup', home: 'G', away: 'H', match: 'G v H', selection: 'O2.5', selectionLabel: 'O2.5', odds: 1.6, status: 'APPROVED', rules: ['RULE_CUP_ROTATION_GOALS'] },
    ],
    pivots: [{ eventId: 'cup', match: 'G v H', home: 'G', away: 'H', selection: 'O2.5', odds: 1.6 }],
  });

  const matches = applyPricingEdge([
    lock('ok', 'A', 'B', 1.4),
    lock('counter', 'C', 'D', 1.45),
    lock('veto', 'E', 'F', 1.5),
    lock('cup', 'G', 'H', 1.55),
    { ...lock('vig', 'I', 'J', 1.42), odds: { homeWin: 1.55, draw: 3.2, awayWin: 4.1 }, highVig: true, vig1x2Pct: 12.1 },
    lock('plain', 'K', 'L', 1.38),
  ], feed, { today: '2026-12-22' });

  const legs = candidateLegs(matches, 'safe');
  const ids = legs.map((leg) => leg.matchId);
  assert.ok(ids.includes('ok'));
  assert.ok(ids.includes('plain'));
  assert.ok(!ids.includes('counter'));
  assert.ok(!ids.includes('veto'));
  assert.ok(!ids.includes('cup'));
  assert.ok(!ids.includes('vig'));

  const slip = buildSlip(matches, { targetOdds: 2, profile: 'safe' });
  assert.ok(slip.legs.every((leg) => !['counter', 'veto', 'cup', 'vig'].includes(leg.matchId)));
});

test('safe slips can take the Double Chance alternative when 1X2 odds are too long', () => {
  const matches = [{
    ...lock('dcsafe', 'Home', 'Away', 2.1),
    odds: { homeWin: 2.1, draw: 3.6, awayWin: 3.4, dc1x: 1.32 },
    dcAlternative: { market: 'dc', pick: 'dc1x', selection: '1X', label: 'Home 1X', odds: 1.32, fair: 0.72, reason: 'draw risk' },
    markets: {
      '1x2': { market: '1x2', pick: 'home', label: 'Home win', sportyOdds: 2.1, sources: 5, agreeing: 4, agreement: 0.86, valueEdge: 0.04 },
      dc: { market: 'dc', pick: 'dc1x', label: 'Home 1X', sportyOdds: 1.32, sources: 5, agreeing: 4, agreement: 0.86, valueEdge: 0.03 },
    },
  }];
  const legs = candidateLegs(matches, 'safe');
  assert.equal(legs.length, 1);
  assert.equal(legs[0].market, 'dc');
  assert.equal(legs[0].pick, 'dc1x');
  assert.equal(legs[0].odds, 1.32);
});

test('joins Pricing Edge legs by team-name and kickoff when event ids differ', () => {
  const feed = normalizePricingEdgeFeed({
    date: '2026-12-22',
    legs: [{
      eventId: 'other-id',
      home: 'Inter',
      away: 'Lazio',
      match: 'Inter v Lazio',
      kickoffGmt: '20:00',
      selection: 'X2',
      selectionLabel: 'Lazio X2',
      odds: 1.92,
      status: 'APPROVED',
      rules: ['SHARP_FORM_DC'],
    }],
  });
  const joined = applyPricingEdge([{
    id: 'sr:match:75360192',
    home: 'Internazionale',
    away: 'Lazio',
    kickoff: '2026-12-22T20:00:00.000Z',
    league: 'Supercoppa',
    odds: { homeWin: 2.05, draw: 3.4, awayWin: 3.8 },
    top: { market: '1x2', pick: 'away', label: 'Away win', sources: 4, agreement: 0.75, sportyOdds: 3.8 },
  }], feed, { today: '2026-12-22' });
  assert.equal(joined[0].pricingEdge.joined, true);
  assert.equal(joined[0].pricingEdge.flags.confirmed, true);
  assert.equal(joined[0].betKings, true);
});

function card(id, home, away, market, pick, sources, agreement) {
  return {
    id,
    home,
    away,
    kickoff: '2026-12-22T19:00:00.000Z',
    highVig: false,
    top: { market, pick, label: pick, sources, agreement, sportyOdds: 1.8 },
  };
}

function lock(id, home, away, odds) {
  return {
    id,
    home,
    away,
    league: 'Test',
    kickoff: '2026-12-22T18:00:00.000Z',
    odds: { homeWin: 2.1, draw: 3.4, awayWin: 3.6 },
    top: {
      market: '1x2',
      pick: 'home',
      label: 'Home win',
      sportyOdds: odds,
      agreement: 0.86,
      sources: 5,
      agreeing: 4,
      blendedPick: 0.62,
      valueEdge: 0.04,
    },
  };
}
