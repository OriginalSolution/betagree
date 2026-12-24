import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMarkets, fixturesFromPages } from '../adapters/sportybet.mjs';
import { fixturesFromPinnacle } from '../adapters/pinnacle.mjs';
import { buildBoardAnchors, fillMatchOdds, oddsCoverage } from './board.mjs';
import { applyMatchSignals } from './signals.mjs';

const kickoff = new Date(Date.now() + 6 * 36e5).toISOString();

test('parses SportyBet 1X2, O/U 2.5, BTTS, and Double Chance markets', () => {
  const row = { odds: {}, markets: {}, implied: {} };
  applyMarkets(row, [
    { id: '1', outcomes: [{ desc: 'Home', odds: '2.10' }, { desc: 'Draw', odds: '3.20' }, { desc: 'Away', odds: '3.40' }] },
    { id: '18', specifier: 'total=2.5', outcomes: [{ desc: 'Over 2.5', odds: '1.90' }, { desc: 'Under 2.5', odds: '1.95' }] },
    { id: '29', outcomes: [{ desc: 'Yes', odds: '1.80' }, { desc: 'No', odds: '2.00' }] },
    { id: '10', outcomes: [{ id: '9', desc: 'Home or Draw', odds: '1.30' }, { id: '10', desc: 'Home or Away', odds: '1.28' }, { id: '11', desc: 'Draw or Away', odds: '1.55' }] },
  ]);
  assert.equal(row.odds.homeWin, 2.1);
  assert.equal(row.odds.over25, 1.9);
  assert.equal(row.odds.bttsYes, 1.8);
  assert.equal(row.odds.dc1x, 1.3);
  assert.equal(row.odds.dc12, 1.28);
  assert.equal(row.odds.dcX2, 1.55);
});

test('keeps partial SportyBet pages instead of dropping the board', () => {
  const fixtures = fixturesFromPages([
    {
      data: {
        tournaments: [
          {
            name: 'Premier League',
            events: [
              {
                eventId: 'sb1',
                homeTeamName: 'Arsenal',
                awayTeamName: 'Chelsea',
                estimateStartTime: Date.parse(kickoff),
                markets: [{ id: '1', outcomes: [{ desc: 'Home', odds: '1.90' }, { desc: 'Draw', odds: '3.50' }, { desc: 'Away', odds: '4.10' }] }],
              },
            ],
          },
        ],
      },
    },
    null,
  ]);
  assert.equal(fixtures.length, 1);
  assert.equal(fixtures[0].odds.homeWin, 1.9);
});

test('falls back to ESPN plus clustered multi-source fixtures when SportyBet is empty', () => {
  const espn = [
    { id: 'e1', home: 'Inter', away: 'Lazio', kickoff, league: 'Serie A', odds: { homeWin: 1.7, draw: 3.6, awayWin: 4.8 } },
  ];
  const results = {
    espn: { fixtures: espn },
    statarea: { fixtures: [{ home: 'Alpha FC', away: 'Beta United', kickoff, league: 'Test League' }] },
    zulubet: { fixtures: [{ home: 'Alpha', away: 'Beta United', kickoff, league: 'Test League' }] },
    vitibet: { fixtures: [{ home: 'Alpha FC', away: 'Beta', kickoff, league: 'Test League' }] },
    olbg: { fixtures: [{ home: 'Solo Home', away: 'Solo Away', kickoff, league: 'Test League' }] },
  };
  const adapters = [
    { id: 'espn' },
    { id: 'statarea' },
    { id: 'zulubet' },
    { id: 'vitibet' },
    { id: 'olbg' },
  ];
  const board = buildBoardAnchors({ sporty: [], espn, results, adapters });
  assert.ok(board.anchors.length >= 2);
  assert.ok(board.anchors.some((row) => row.home === 'Inter' && row.away === 'Lazio'));
  assert.ok(board.anchors.some((row) => /alpha/i.test(row.home) && /beta/i.test(row.away)));
  assert.ok(board.anchors.length > espn.length);
  assert.notEqual(board.anchor, 'espn');

  const withPinnacle = buildBoardAnchors({
    sporty: [],
    espn,
    results: {
      ...results,
      pinnacle: { fixtures: [{ id: 'p1', home: 'Pinnacle Home', away: 'Pinnacle Away', kickoff, odds: { homeWin: 2.05, draw: 3.2, awayWin: 3.6 } }] },
    },
    adapters,
  });
  assert.ok(withPinnacle.anchors.some((row) => row.home === 'Pinnacle Home'));
});

test('fills missing markets from ESPN, other adapters, and previous odds', () => {
  const match = {
    id: 'm1',
    home: 'Hull City',
    away: 'Leeds United',
    kickoff,
    odds: { homeWin: 2.2 },
    sources: {
      sportybet: { odds: { homeWin: 2.2 } },
      espn: { odds: { homeWin: 2.3, draw: 3.3, awayWin: 3.1, over25: 1.85, under25: 1.95 } },
      pinnacle: { odds: { bttsYes: 1.7, bttsNo: 2.1 } },
    },
  };
  const filled = fillMatchOdds(match, {
    previousMatches: [{ id: 'm1', home: 'Hull City', away: 'Leeds United', kickoff, odds: { dc1x: 1.33, dcX2: 1.62, dc12: 1.29 } }],
  });
  assert.equal(filled.odds.homeWin, 2.2);
  assert.equal(filled.odds.draw, 3.3);
  assert.equal(filled.odds.over25, 1.85);
  assert.equal(filled.odds.bttsYes, 1.7);
  assert.equal(filled.odds.dc1x, 1.33);
  assert.equal(filled.oddsSources.draw, 'espn');
  assert.equal(filled.oddsSources.bttsYes, 'pinnacle');
  assert.equal(filled.oddsSources.dc1x, 'carried-forward');
  assert.equal(filled.oddsMeta.carriedForward, true);

  const coverage = oddsCoverage([filled]);
  assert.equal(coverage.oneXtwo, 1);
  assert.equal(coverage.ou25, 1);
  assert.equal(coverage.btts, 1);
  assert.equal(coverage.doubleChance, 1);
});

test('does not confirm steam from carried-forward odds', () => {
  const signaled = applyMatchSignals(
    {
      odds: { homeWin: 1.7 },
      oddsSources: { homeWin: 'carried-forward' },
      oddsMeta: { carriedForward: true, live: false, liveSporty: false },
      top: { market: '1x2', pick: 'home', sources: 4 },
      markets: { '1x2': { pick: 'home', agreement: 0.8, breakdown: [] } },
    },
    { previousOdds: { homeWin: 1.95 } },
  );
  assert.equal(signaled.steam.confirmed, false);
  assert.equal(signaled.steam.status, 'carried-forward');
});

test('parses Pinnacle moneyline and 2.5 totals into decimal odds', () => {
  const fixtures = fixturesFromPinnacle(
    [
      {
        id: 11,
        type: 'matchup',
        startTime: kickoff,
        league: { name: 'England - Premier League' },
        participants: [
          { alignment: 'home', name: 'Arsenal' },
          { alignment: 'away', name: 'Chelsea' },
        ],
      },
    ],
    [
      {
        matchupId: 11,
        period: 0,
        type: 'moneyline',
        key: 's;0;m',
        prices: [
          { designation: 'home', price: -120 },
          { designation: 'draw', price: 250 },
          { designation: 'away', price: 310 },
        ],
      },
      {
        matchupId: 11,
        period: 0,
        type: 'total',
        key: 's;0;ou;2.5',
        prices: [
          { designation: 'over', points: 2.5, price: -110 },
          { designation: 'under', points: 2.5, price: -110 },
        ],
      },
    ],
  );
  assert.equal(fixtures.length, 1);
  assert.ok(fixtures[0].odds.homeWin > 1.8 && fixtures[0].odds.homeWin < 1.9);
  assert.ok(fixtures[0].odds.over25 > 1.9 && fixtures[0].odds.over25 < 1.92);
});
