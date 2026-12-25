import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBetkingPayload, buildBetkingBoard, attachBetkingPicks } from './betking.mjs';
import { buildBetexBoard, mapBetexSelection } from './betex-board.mjs';
import { isSrlMatch } from './srl.mjs';
import { loadRegistry } from '../adapters/registry.mjs';
import { buildFeedCatalog } from './sportybet-book.mjs';
import { normalizePricingEdgeFeed } from './pricing-edge.mjs';

const SAMPLE = {
  AreaMatches: [
    {
      SportName: 'Football',
      Area: { AreaName: 'Popular' },
      Items: [
        {
          ItemID: 1,
          ItemName: 'Aston Villa - Leeds',
          ItemDate: '2099-12-26T13:30:00+01:00',
          TournamentName: 'Premier League',
          CategoryName: 'England',
          Teams: [{ Name: 'Aston Villa', ItemOrder: 1 }, { Name: 'Leeds', ItemOrder: 2 }],
          OddsCollection: [
            { OddsType: { OddsTypeName: '1X2' }, MatchOdds: [
              { OddAttribute: { OddName: '1' }, Outcome: { OddOutcome: 2.23 } },
              { OddAttribute: { OddName: 'X' }, Outcome: { OddOutcome: 3.5 } },
              { OddAttribute: { OddName: '2' }, Outcome: { OddOutcome: 3.25 } },
            ] },
            { OddsType: { OddsTypeName: 'Double Chance' }, MatchOdds: [
              { OddAttribute: { OddName: '1X' }, Outcome: { OddOutcome: 1.35 } },
              { OddAttribute: { OddName: '12' }, Outcome: { OddOutcome: 1.31 } },
              { OddAttribute: { OddName: 'X2' }, Outcome: { OddOutcome: 1.68 } },
            ] },
            { OddsType: { OddsTypeName: 'Total Goals 2.5' }, SpecialBetValue: 2.5, MatchOdds: [
              { OddAttribute: { OddName: 'Over' }, Outcome: { OddOutcome: 1.89 } },
              { OddAttribute: { OddName: 'Under' }, Outcome: { OddOutcome: 1.9 } },
            ] },
          ],
        },
        {
          ItemID: 2,
          ItemName: 'Portugal SRL - Croatia SRL',
          ItemDate: '2099-12-26T18:00:00+01:00',
          TournamentName: 'SRL International Friendlies',
          CategoryName: 'Simulated Reality League',
          Teams: [{ Name: 'Portugal SRL', ItemOrder: 1 }, { Name: 'Croatia SRL', ItemOrder: 2 }],
          OddsCollection: [
            { OddsType: { OddsTypeName: '1X2' }, MatchOdds: [
              { OddAttribute: { OddName: '1' }, Outcome: { OddOutcome: 2.1 } },
              { OddAttribute: { OddName: 'X' }, Outcome: { OddOutcome: 3.2 } },
              { OddAttribute: { OddName: '2' }, Outcome: { OddOutcome: 3.4 } },
            ] },
          ],
        },
      ],
    },
  ],
};

test('parses BetKing popular fixtures and drops SRL', () => {
  const fixtures = parseBetkingPayload(SAMPLE);
  assert.equal(fixtures.length, 1);
  assert.equal(fixtures[0].home, 'Aston Villa');
  assert.equal(fixtures[0].away, 'Leeds');
  assert.equal(fixtures[0].odds.homeWin, 2.23);
  assert.equal(fixtures[0].odds.over25, 1.89);
  assert.equal(fixtures[0].markets['1x2'].pick, 'home');
  assert.equal(isSrlMatch(fixtures[0]), false);
});

test('matches BetKing fixtures onto consensus and keeps DNA fields', () => {
  const fixtures = parseBetkingPayload(SAMPLE);
  const matches = [{
    id: 'sr:match:1',
    home: 'Aston Villa',
    away: 'Leeds United',
    kickoff: fixtures[0].kickoff,
    league: 'Premier League',
    odds: { homeWin: 2.2, draw: 3.4, awayWin: 3.3 },
    top: { market: '1x2', pick: 'home', label: 'Home win', agreement: 0.8, sources: 6, agreeing: 5, sportyOdds: 2.2, valueEdge: 0.03, booking: { eventId: 'sr:match:1', marketId: '1', specifier: null, outcomeId: '1' } },
    markets: { '1x2': { market: '1x2', pick: 'home', label: 'Home win', agreement: 0.8, sources: 6, sportyOdds: 2.2, booking: { eventId: 'sr:match:1', marketId: '1', specifier: null, outcomeId: '1' } } },
    squadVerdict: { badge: 'Confirm', detail: 'Full strength', formLine: 'WWDLW vs LDWDL' },
    formDna: { available: true, home: { last5: 'WWDLW', ftsRate: 0.2 }, away: { last5: 'LDWDL', ftsRate: 0.4 } },
  }];
  const board = buildBetkingBoard(fixtures, matches);
  assert.equal(board.length, 1);
  assert.equal(board[0].matched, true);
  assert.equal(board[0].dnaBadge, 'Confirm');
  const attached = attachBetkingPicks(matches, board);
  assert.equal(attached[0].betkingPick.pick, 'home');
});

test('maps BetEX selections and registers booking feeds', async () => {
  assert.deepEqual(mapBetexSelection('1X'), { market: 'dc', pick: 'dc1x' });
  assert.deepEqual(mapBetexSelection('GG'), { market: 'btts', pick: 'yes' });
  const adapters = await loadRegistry();
  assert.ok(adapters.some((adapter) => adapter.id === 'betking'));
  const feed = normalizePricingEdgeFeed({
    date: '2099-12-26',
    legs: [
      { eventId: 'sr:match:1', home: 'Aston Villa', away: 'Leeds', match: 'Aston Villa v Leeds', selection: '1X', selectionLabel: 'Aston Villa 1X', odds: 1.35, status: 'APPROVED', fairImpliedProb: 0.7, kickoffGmt: '12:30' },
      { eventId: 'srl', home: 'Portugal SRL', away: 'Croatia SRL', match: 'Portugal SRL v Croatia SRL', league: 'SRL International Friendlies', selection: '1', odds: 1.8, status: 'APPROVED' },
    ],
    slip: { nLegs: 1, legs: [{ eventId: 'sr:match:1', selection: '1X', home: 'Aston Villa', away: 'Leeds', odds: 1.35, status: 'APPROVED' }] },
  });
  assert.equal(feed.legs.length, 1);
  const board = buildBetexBoard(feed, [{
    id: 'sr:match:1',
    home: 'Aston Villa',
    away: 'Leeds',
    kickoff: '2099-12-26T12:30:00.000Z',
    league: 'Premier League',
    markets: { dc: { market: 'dc', pick: 'dc1x', label: 'Home or Draw', sportyOdds: 1.35, sources: 4, agreement: 0.75 } },
    top: { market: '1x2', pick: 'home', label: 'Home win', sources: 4, agreement: 0.75, sportyOdds: 2.2 },
  }]);
  assert.equal(board.length, 1);
  assert.equal(board[0].matched, true);
  const catalog = buildFeedCatalog([{
    id: 'sr:match:1',
    home: 'Aston Villa',
    away: 'Leeds',
    league: 'Premier League',
    kickoff: '2099-12-26T12:30:00.000Z',
    odds: { homeWin: 2.2 },
    markets: { dc: { market: 'dc', pick: 'dc1x', label: 'Home or Draw', sportyOdds: 1.35, sources: 4, agreeing: 3, agreement: 0.8, booking: { eventId: 'sr:match:1', marketId: '10', specifier: null, outcomeId: '9' } } },
    selections: { dc: { marketId: '10', specifier: null, outcomes: { dc1x: { outcomeId: '9', odds: 1.35 } } } },
    top: { market: 'dc', pick: 'dc1x', label: 'Home or Draw', sportyOdds: 1.35, sources: 4, agreement: 0.8 },
    betexPick: { market: 'dc', pick: 'dc1x', label: 'Aston Villa 1X', odds: 1.35, agreement: 0.75, sources: 4 },
    betexSlip: true,
    betkingPick: { market: 'dc', pick: 'dc1x', label: 'Home or Draw', odds: 1.35, agreement: 0.75, sources: 4 },
  }], { now: new Date('2099-12-26T08:00:00.000Z') });
  assert.ok(catalog.betex.variants.market.legs.length >= 1);
  assert.ok(catalog.betking.variants.confidence);
  assert.equal(catalog['betex-slip'].legs.length, 1);
});
