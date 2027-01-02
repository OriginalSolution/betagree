import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackRecord,
  currentStreak,
  gradeSettledPick,
  snapshotMatchPicks,
  summarizePicks,
} from './track-record.mjs';

const finished = {
  id: 'espn-1',
  home: 'Internazionale',
  away: 'Lazio',
  kickoff: '2026-12-22T20:00:00.000Z',
  league: 'Serie A',
  score: { home: 1, away: 2 },
  source: 'espn',
};

test('snapshots consensus and source picks without inventing odds', () => {
  const rows = snapshotMatchPicks({
    id: 'sr:match:1',
    home: 'Internazionale',
    away: 'Lazio',
    kickoff: '2026-12-22T20:00:00.000Z',
    league: 'Serie A',
    top: { market: '1x2', pick: 'away', label: 'Away win', sportyOdds: 3.4, blendedPick: 0.41 },
    markets: {
      '1x2': {
        pick: 'away',
        sportyOdds: 3.4,
        breakdown: [{ source: 'espn', name: 'ESPN', pick: 'away', label: 'Away win', probability: 0.44 }],
      },
    },
    marketInvestigation: { triggered: true, verdict: 'value', headline: 'Clean Value' },
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].source, 'betagree');
  assert.equal(rows[0].odds, 3.4);
  assert.equal(rows[0].verdictLabel, 'Verified Value');
  assert.equal(rows[1].source, 'espn');
});

test('grades won, lost, and void outcomes from a real score shape', () => {
  const won = gradeSettledPick({ market: '1x2', pick: 'away', odds: 3.4 }, finished);
  const lost = gradeSettledPick({ market: 'ou25', pick: 'under', odds: 1.9 }, finished);
  const drawn = gradeSettledPick({ market: 'dnb', pick: 'home', odds: 1.7 }, { ...finished, score: { home: 1, away: 1 } });
  assert.equal(won.outcome, 'WON');
  assert.equal(won.profit, 2.4);
  assert.equal(lost.outcome, 'LOST');
  assert.equal(lost.profit, -1);
  assert.equal(drawn.outcome, 'VOID');
});

test('computes hit rate, ROI, and streak from settled consensus picks', () => {
  const settled = [
    { outcome: 'WON', profit: 1.2, roiEligible: true, kickoff: '2026-12-22T20:00:00.000Z' },
    { outcome: 'WON', profit: 0.8, roiEligible: true, kickoff: '2026-12-22T18:00:00.000Z' },
    { outcome: 'LOST', profit: -1, roiEligible: true, kickoff: '2026-12-21T18:00:00.000Z' },
    { outcome: 'VOID', profit: 0, roiEligible: false, kickoff: '2026-12-21T16:00:00.000Z' },
  ];
  const kpis = summarizePicks(settled);
  assert.equal(kpis.won, 2);
  assert.equal(kpis.lost, 1);
  assert.equal(kpis.hitRate, 2 / 3);
  assert.equal(kpis.winRate, 0.5);
  assert.equal(kpis.roi, 1 / 3);
  assert.deepEqual(currentStreak(settled), { type: 'WON', count: 2, label: '2W' });
});

test('settles pending consensus picks against finished ESPN-shaped results', () => {
  const track = buildTrackRecord({
    pendingIncoming: snapshotMatchPicks({
      id: 'sr:match:1',
      home: 'Internazionale',
      away: 'Lazio',
      kickoff: '2026-12-22T20:00:00.000Z',
      league: 'Serie A',
      top: { market: '1x2', pick: 'away', label: 'Away win', sportyOdds: 3.4, blendedPick: 0.41 },
      markets: {},
    }),
    results: [finished],
    registry: [],
    now: new Date('2026-12-23T11:00:00.000Z'),
  });
  assert.equal(track.settledCount, 1);
  assert.equal(track.pendingCount, 0);
  assert.equal(track.settled[0].outcome, 'WON');
  assert.equal(track.settled[0].finalScore, '1-2');
  assert.equal(track.kpis.allTime.hitRate, 1);
});

test('expires unsettled picks ten days after kickoff using the supplied time', () => {
  const pendingIncoming = snapshotMatchPicks({
    id: 'sr:match:1',
    home: 'Internazionale',
    away: 'Lazio',
    kickoff: '2026-12-22T20:00:00.000Z',
    league: 'Serie A',
    top: { market: '1x2', pick: 'away', label: 'Away win', sportyOdds: 3.4, blendedPick: 0.41 },
    markets: {},
  });
  const within = buildTrackRecord({ pendingIncoming, results: [], now: new Date('2027-01-01T20:00:00.000Z') });
  assert.equal(within.pendingCount, 1);
  const expired = buildTrackRecord({ pendingIncoming, results: [finished], now: new Date('2027-01-01T20:00:01.000Z') });
  assert.equal(expired.pendingCount, 0);
  assert.equal(expired.settledCount, 0);
});

test('never snapshots SRL fixtures', () => {
  const rows = snapshotMatchPicks({
    id: 'srl',
    home: 'Arsenal SRL',
    away: 'Chelsea SRL',
    league: 'Simulated Reality League',
    kickoff: '2026-12-22T20:00:00.000Z',
    top: { market: '1x2', pick: 'home', sportyOdds: 1.8 },
    markets: {},
  });
  assert.equal(rows.length, 0);
});
