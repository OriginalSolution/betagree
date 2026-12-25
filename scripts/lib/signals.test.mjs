import test from 'node:test';
import assert from 'node:assert/strict';
import { autoWeight, brierScore, chaosScore, detectSteam, detectTrap, isTopModel, outcomeForMarket, pickWins } from './signals.mjs';
import { gradePending, mergePending, snapshotOdds } from './history.mjs';
import { buildSlip, candidateLegs, removeLeg, replaceLeg } from './slip.mjs';

test('flags a trap when tipsters lean hard and models or odds disagree', () => {
  const match = {
    odds: { homeWin: 3.4, draw: 3.3, awayWin: 2.05 },
    implied: { '1x2': { home: 0.28, draw: 0.29, away: 0.43 } },
    markets: {
      '1x2': {
        pick: 'home',
        breakdown: [
          { source: 'olbg', category: 'community', pick: 'home' },
          { source: 'tips180', category: 'editorial', pick: 'home' },
          { source: 'supatips', category: 'editorial', pick: 'home' },
          { source: 'statarea', category: 'statistical model', pick: 'away' },
          { source: 'zulubet', category: 'statistical model', pick: 'away' },
          { source: 'vitibet', category: 'statistical model', pick: 'draw' },
        ],
      },
    },
  };
  const trap = detectTrap(match, '1x2');
  assert.equal(trap.alert, true);
  assert.equal(trap.tipsterPick, 'home');
  assert.ok(trap.tipsterShare >= 0.65);
  assert.equal(trap.modelPick, 'away');
});

test('does not double-count sister tipsters in trap alerts', () => {
  const match = {
    implied: { '1x2': { home: 0.28, draw: 0.29, away: 0.43 } },
    markets: {
      '1x2': {
        breakdown: [
          { source: 'mybets', category: 'editorial', pick: 'home', sisterGroup: 'siron_apps' },
          { source: 'footballsuper', category: 'editorial', pick: 'home', sisterGroup: 'siron_apps' },
          { source: 'statarea', category: 'statistical model', pick: 'away' },
          { source: 'zulubet', category: 'statistical model', pick: 'away' },
        ],
      },
    },
  };
  const trap = detectTrap(match, '1x2');
  assert.equal(trap.tipsterSources, 1);
  assert.equal(trap.alert, false);
});

test('does not flag a trap when tipsters and models agree', () => {
  const match = {
    implied: { '1x2': { home: 0.52, draw: 0.26, away: 0.22 } },
    markets: {
      '1x2': {
        breakdown: [
          { source: 'olbg', category: 'community', pick: 'home' },
          { source: 'tips180', category: 'editorial', pick: 'home' },
          { source: 'statarea', category: 'statistical model', pick: 'home' },
          { source: 'zulubet', category: 'statistical model', pick: 'home' },
        ],
      },
    },
  };
  assert.equal(detectTrap(match, '1x2').alert, false);
});

test('scores chaos from split source votes', () => {
  const split = chaosScore({
    market: '1x2',
    pick: 'home',
    agreement: 0.6,
    breakdown: [
      { pick: 'home' },
      { pick: 'home' },
      { pick: 'draw' },
      { pick: 'away' },
      { pick: 'away' },
    ],
  });
  const locked = chaosScore({
    market: '1x2',
    pick: 'home',
    agreement: 1,
    breakdown: [{ pick: 'home' }, { pick: 'home' }, { pick: 'home' }, { pick: 'home' }],
  });
  assert.equal(split.high, true);
  assert.ok(split.score > locked.score);
  assert.equal(locked.high, false);
});

test('confirms steam only after a previous odds snapshot shortens with consensus', () => {
  const first = detectSteam({
    currentOdds: { homeWin: 1.9 },
    previousOdds: null,
    marketId: '1x2',
    pick: 'home',
    sources: 4,
  });
  assert.equal(first.status, 'collecting');
  assert.equal(first.confirmed, false);

  const steamed = detectSteam({
    currentOdds: { homeWin: 1.72 },
    previousOdds: { homeWin: 1.95 },
    marketId: '1x2',
    pick: 'home',
    sources: 4,
  });
  assert.equal(steamed.confirmed, true);
  assert.ok(steamed.deltaOdds < 0);
  assert.ok(steamed.impliedShift > 0);

  const drifted = detectSteam({
    currentOdds: { homeWin: 2.1 },
    previousOdds: { homeWin: 1.9 },
    marketId: '1x2',
    pick: 'home',
    sources: 4,
  });
  assert.equal(drifted.confirmed, false);
});

test('grades finished scores and leaves hit rate empty until results exist', () => {
  assert.equal(outcomeForMarket('1x2', { home: 2, away: 1 }), 'home');
  assert.equal(outcomeForMarket('ou25', { home: 1, away: 1 }), 'under');
  assert.equal(outcomeForMarket('btts', { home: 1, away: 0 }), 'no');
  assert.ok(brierScore({ home: 0.7, draw: 0.2, away: 0.1 }, 'home', ['home', 'draw', 'away']) < 0.2);

  const graded = gradePending(
    {
      pending: [
        {
          id: 'm1',
          home: 'Inter',
          away: 'Lazio',
          kickoff: '2026-12-21T20:00:00.000Z',
          league: 'Serie A',
          picks: [
            { source: 'statarea', market: '1x2', pick: 'home', probs: { home: 0.62, draw: 0.22, away: 0.16 } },
            { source: 'olbg', market: '1x2', pick: 'away', probs: { home: 0.3, draw: 0.3, away: 0.4 } },
          ],
        },
      ],
      sources: {},
      gradedIds: [],
      recent: [],
      gradedMatches: 0,
    },
    [{ id: 'espn1', home: 'Internazionale', away: 'Lazio', kickoff: '2026-12-21T20:05:00.000Z', score: { home: 2, away: 0 }, source: 'espn' }],
  );
  assert.equal(graded.gradedMatches, 1);
  assert.equal(graded.sources.statarea.wins, 1);
  assert.equal(graded.sources.olbg.losses, 1);
  assert.equal(graded.sources.statarea.hitRate, 1);
  assert.equal(graded.pending.length, 0);
});

test('auto-weights only after enough graded picks and keeps base weight while tracking', () => {
  assert.equal(autoWeight(1.1, { graded: 3, hitRate: 0.9, brier: 0.18 }), 1.1);
  assert.equal(autoWeight(1.1, { graded: 12, hitRate: 0.72, brier: 0.18, wins: 9 }), 1.1);
  const boosted = autoWeight(1.1, { graded: 18, hitRate: 0.72, brier: 0.18, wins: 13 });
  const reduced = autoWeight(1.1, { graded: 18, hitRate: 0.32, brier: 0.4, wins: 6 });
  assert.ok(boosted > 1.1);
  assert.ok(reduced < 1.1);
  assert.equal(isTopModel({ graded: 12, hitRate: 0.72 }), true);
  assert.equal(isTopModel({ graded: 4, hitRate: 0.9 }), false);
});

test('grades Double Chance covers from the final score', () => {
  assert.equal(outcomeForMarket('dc', { home: 1, away: 1 }), 'dc1x');
  assert.equal(pickWins('dc', 'dc1x', { home: 1, away: 1 }), true);
  assert.equal(pickWins('dc', 'dcX2', { home: 0, away: 2 }), true);
  assert.equal(pickWins('dc', '1X', { home: 0, away: 1 }), false);
});

test('builds a smart acca toward the target odds and supports swap or remove', () => {
  const matches = [
    lock('a', 'Alpha', 'Beta', 'League A', 1.4, 0.86, 0.04),
    lock('b', 'Gamma', 'Delta', 'League B', 1.38, 0.84, 0.03),
    lock('c', 'Epsilon', 'Zeta', 'League C', 1.4, 0.82, 0.02),
    lock('d', 'Eta', 'Theta', 'League D', 1.36, 0.81, 0.05),
    { ...lock('trap', 'Trap', 'Home', 'League E', 1.35, 0.9, 0.02), trap: { alert: true } },
  ];
  const safe = candidateLegs(matches, 'safe');
  assert.ok(safe.every((leg) => leg.agreement >= 0.8));
  assert.ok(!safe.some((leg) => leg.matchId === 'trap'));

  const slip = buildSlip(matches, { targetOdds: 2, profile: 'safe' });
  assert.ok(slip.legs.length >= 2);
  assert.ok(slip.combinedOdds >= 2);
  assert.ok(slip.blendedWin > 0 && slip.blendedWin < 1);
  const ids = new Set(slip.legs.map((leg) => leg.matchId));
  assert.equal(ids.size, slip.legs.length);

  const swapped = replaceLeg(slip, matches, slip.legs[0].matchId);
  assert.equal(swapped.legs.length, slip.legs.length);
  assert.notEqual(swapped.legs[0].matchId, slip.legs[0].matchId);

  const trimmed = removeLeg(slip, slip.legs[0].matchId);
  assert.equal(trimmed.legs.length, slip.legs.length - 1);
});

test('records opening odds and leaves previous odds empty on the first snapshot', () => {
  const first = snapshotOdds({ matches: {} }, [{ id: 'm1', odds: { homeWin: 2.1 } }], '2026-12-22T10:00:00.000Z');
  assert.equal(first.matches[0].previousOdds, null);
  assert.deepEqual(first.matches[0].openingOdds, { homeWin: 2.1 });
  const second = snapshotOdds(first.history, [{ id: 'm1', odds: { homeWin: 1.9 } }], '2026-12-22T11:00:00.000Z');
  assert.deepEqual(second.matches[0].previousOdds, { homeWin: 2.1 });
  assert.deepEqual(second.matches[0].openingOdds, { homeWin: 2.1 });
  assert.equal(mergePending([{ id: 'old', kickoff: '2026-12-22T12:00:00.000Z' }], [], ['old']).length, 0);
});

function lock(id, home, away, league, odds, agreement, edge) {
  return {
    id,
    home,
    away,
    league,
    kickoff: '2026-12-22T18:00:00.000Z',
    top: {
      market: '1x2',
      pick: 'home',
      label: 'Home win',
      sportyOdds: odds,
      agreement,
      sources: 5,
      agreeing: 4,
      blendedPick: 0.62,
      valueEdge: edge,
    },
  };
}
