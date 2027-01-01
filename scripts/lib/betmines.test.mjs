import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  formScore,
  ftsRateFromSeason,
  mapPrediction,
  parseAdapterFixture,
  parseAdvancedTeams,
  parseFixtureInfo,
  parseFixtureRow,
  parseLeagueStats,
  parseLeaguesCatalog,
  parseLoginResponse,
  parseSuggestedBets,
  parseTopLeagues,
  parseTrendsPayload,
} from './betmines-parse.mjs';
import {
  bookableLegs,
  buildBetminesBoards,
  compositeScore,
  passesStatsFilter,
  splitDayCodes,
} from './betmines.mjs';
import { catalogBetminesJobs } from './betmines-book.mjs';
import { acceptBetminesResponse, credentialsFromEnv, isoNoMs, isCloudflareBlock, parseCurlStdout } from './betmines-client.mjs';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/betmines');

async function sample(name) {
  return JSON.parse(await readFile(join(FIXTURES, name), 'utf8'));
}

test('parses BetMines fixture, probability, and prediction fields from the scout sample', async () => {
  const rows = (await sample('sample-fixtures-today.json')).filter((row) => row && typeof row === 'object');
  assert.ok(rows.length >= 2);
  const live = parseFixtureRow(rows[0], { allowLive: true });
  assert.equal(live.home, 'Auckland');
  assert.equal(live.away, 'Adelaide United');
  assert.equal(live.prediction, 'O15');
  assert.equal(mapPrediction('O15').market, 'ou15');
  const ns = {
    ...rows[0],
    timeStatus: 'NS',
    dateTime: '2099-01-01T16:00:00Z',
  };
  const adapter = parseAdapterFixture(ns);
  assert.equal(adapter.home, 'Auckland');
  assert.equal(adapter.markets.ou15.pick, 'over');
  assert.ok(adapter.markets['1x2'].probs.home > 0.4);
  assert.equal(adapter.markets.btts.pick, 'yes');
});

test('reads form and FTS from fixture info without inventing xG', async () => {
  const info = parseFixtureInfo(await sample('sample-fixture-info.json'));
  assert.equal(info.home, 'Millwall');
  assert.equal(info.away, 'Wolverhampton Wanderers');
  assert.equal(info.homeForm, 'DDDWW');
  assert.equal(info.awayForm, 'WDLDD');
  assert.ok(info.homeFts > 0);
  assert.equal(info.prediction, 'O15');
  assert.equal(formScore('DDDWW'), 0.7);
  assert.equal(ftsRateFromSeason({ failedToScore: { total: 6 }, totalMatches: 20 }), 0.3);
});

test('parses suggested bets, trends, advanced teams, and league baselines from samples', async () => {
  const suggested = parseSuggestedBets(await sample('sample-suggested-daily-bets.json'));
  assert.ok(suggested.length >= 1);
  assert.equal(suggested[0].mapped.market, 'ou15');
  assert.notEqual(suggested[0].mapped.pick, 'no');

  const trends = parseTrendsPayload(await sample('sample-trends-top.json'));
  assert.ok(trends.length >= 2);
  assert.equal(trends[0].percentage, 1);
  assert.ok(trends[0].home);

  const grouped = parseTrendsPayload(await sample('sample-trends-fixtures.json'));
  assert.ok(grouped.length >= 1);

  const advanced = parseAdvancedTeams(await sample('sample-advanced-team-stats.json'));
  assert.equal(advanced.length, 3);
  assert.equal(advanced[0].frequency, 1);

  const leagues = parseLeagueStats(await sample('sample-best-leagues-stats.json'));
  assert.ok(leagues[0].avgGoals > 2);
  assert.ok(leagues[0].over25 > 0.5);

  const catalog = parseLeaguesCatalog(await sample('sample-leagues-countries.json'));
  assert.ok(catalog.some((row) => row.name === 'Champions League'));
  const top = parseTopLeagues(await sample('sample-leagues-topleagues.json'));
  assert.equal(top[0].name, 'Premier League');
});

test('login parser reads a token and never requires a hardcoded username', async () => {
  const login = parseLoginResponse(await sample('sample-login-response.json'));
  assert.equal(login.token, '[redacted]');
  assert.equal(credentialsFromEnv({}), null);
  assert.deepEqual(credentialsFromEnv({ BETMINES_USERNAME: 'owner@example.com', BETMINES_PASSWORD: 'secret' }), {
    username: 'owner@example.com',
    password: 'secret',
  });
  assert.equal(isoNoMs('2027-01-01T00:00:00.000Z'), '2027-01-01T00:00:00Z');
  assert.equal(isCloudflareBlock(403, '<html>Attention Required! | Cloudflare</html>'), true);
  const parsed = parseCurlStdout('[{"id":1}]\n__HTTP_STATUS__:200\n');
  assert.equal(parsed.status, 200);
  assert.equal(parsed.body, '[{"id":1}]');
  const accepted = acceptBetminesResponse({ status: 200, body: '[{"id":1}]' });
  assert.equal(accepted.ok, true);
  const blocked = acceptBetminesResponse({ status: 403, body: '<html>Attention Required! | Cloudflare</html>' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.blocked, true);
  const precondition = acceptBetminesResponse({ status: 412, body: '{"message":"precondition"}' });
  assert.equal(precondition.ok, false);
  assert.equal(precondition.error.status, 412);
});

test('ranks BetMines tabs and keeps BetMines × Consensus on filtered multi-source picks', async () => {
  const info = parseFixtureInfo(await sample('sample-fixture-info.json'));
  const snapshot = {
    premium: true,
    reachable: true,
    fixtures: [{
      id: '19722018',
      home: 'Millwall',
      away: 'Wolverhampton Wanderers',
      kickoff: '2099-01-01T15:00:00.000Z',
      league: 'England · Championship',
      prediction: 'O15',
      predictionOdd: 1.28,
      bestOddProbability: 0.74,
      odds: { over15: 1.28 },
    }],
    infoById: { 19722018: info },
    trends: parseTrendsPayload(await sample('sample-trends-top.json')).map((row) => ({
      ...row,
      fixtureId: '19722018',
      home: 'Millwall',
      away: 'Wolverhampton Wanderers',
      mapped: { market: 'ou15', pick: 'over' },
      percentage: 0.82,
    })),
    advanced: [{ team: 'Millwall', frequency: 0.8, event: 'totalOver15' }],
    leagueStats: [{ name: 'Championship', avgGoals: 2.7, over15: 0.78, over25: 0.52, btts: 0.55, played: 20, homeWin: 0.44, draw: 0.26, awayWin: 0.3 }],
    topLeagues: [{ name: 'Championship', important: true, priority: 1 }],
    suggested: parseSuggestedBets(await sample('sample-suggested-daily-bets.json')),
  };
  const matches = [{
    id: 'sr:match:millwall',
    home: 'Millwall',
    away: 'Wolverhampton Wanderers',
    league: 'England · Championship',
    kickoff: '2099-01-01T15:00:00.000Z',
    formDna: { home: { ftsRate: 0.2 }, away: { ftsRate: 0.25 } },
    markets: {
      ou15: {
        market: 'ou15',
        pick: 'over',
        label: 'Over 1.5',
        agreement: 0.86,
        agreeing: 6,
        sources: 7,
        sportyOdds: 1.28,
        booking: { eventId: 'sr:match:millwall', marketId: '18', specifier: 'total=1.5', outcomeId: '12' },
      },
    },
  }];
  const boards = buildBetminesBoards(snapshot, matches, { now: new Date('2099-01-01T08:00:00.000Z'), sourceWeight: 1.2 });
  assert.ok(boards.tabs.suggested.rows.length >= 1);
  assert.ok(boards.tabs.trends.rows.length >= 1);
  assert.ok(boards.tabs.advanced.rows.length >= 1);
  assert.ok(boards.tabs.leagues.rows.length >= 1);
  assert.ok(boards.tabs['best-leagues'].rows.length >= 1);
  assert.ok(boards.tabs['best-odds'].rows.length >= 1);
  assert.ok(boards.consensusMarket.rows.length >= 1);
  assert.equal(boards.consensusMarket.rows[0].consensus, true);
  assert.equal(boards.consensusMarket.rows[0].passesStatsFilter, true);
  assert.ok(boards.consensusMarket.rows[0].score > 0.5);
  assert.equal(boards.xgAvailable, false);

  const rankedHigh = compositeScore({ trendPct: 0.9, homeFormScore: 0.8, awayFormScore: 0.7, homeFts: 0.1, awayFts: 0.2, leagueAlign: 0.8, consensus: true, agreement: 0.9, sources: 8 }, { sourceWeight: 1.2 });
  const rankedLow = compositeScore({ trendPct: 0.4, homeFormScore: 0.3, awayFormScore: 0.3, homeFts: 0.6, awayFts: 0.6, leagueAlign: 0.3, consensus: false }, { sourceWeight: 1 });
  assert.ok(rankedHigh > rankedLow);
  assert.equal(passesStatsFilter({ trendPct: 0.8, advancedFreq: 0.7, homeFormScore: 0.6, awayFormScore: 0.6, homeFts: 0.2, awayFts: 0.2 }), true);
});

test('splits ranked day slips at 10 legs and books only consensus-capped selections', () => {
  const rows = Array.from({ length: 12 }, (_, index) => ({
    dateKey: '2099-01-01',
    kickoff: `2099-01-01T${String(10 + (index % 10)).padStart(2, '0')}:00:00.000Z`,
    score: 1 - index * 0.01,
    home: `Home ${index}`,
    away: `Away ${index}`,
  }));
  const days = splitDayCodes(rows);
  assert.equal(days.length, 1);
  assert.equal(days[0].slips.length, 2);
  assert.equal(days[0].slips[0].length, 10);
  assert.equal(days[0].slips[1].length, 2);

  const matches = [{
    id: 'sr:match:1',
    home: 'Alpha',
    away: 'Beta',
    league: 'Premier League',
    kickoff: '2099-01-01T15:00:00.000Z',
    markets: {
      ou15: {
        market: 'ou15',
        pick: 'over',
        label: 'Over 1.5',
        sources: 4,
        agreeing: 4,
        agreement: 1,
        sportyOdds: 1.28,
        booking: { eventId: 'sr:match:1', marketId: '18', specifier: 'total=1.5', outcomeId: '12' },
      },
      btts: {
        market: 'btts',
        pick: 'no',
        label: 'BTTS No',
        sources: 4,
        agreement: 1,
        sportyOdds: 1.3,
      },
    },
  }];
  const legs = bookableLegs([
    { matchId: 'sr:match:1', home: 'Alpha', away: 'Beta', market: 'ou15', pick: 'over', consensus: true, odds: 1.28 },
    { matchId: 'sr:match:1', home: 'Alpha', away: 'Beta', market: 'btts', pick: 'no', consensus: true, odds: 1.3 },
    { matchId: 'sr:match:srl', home: 'SRL Home', away: 'SRL Away', league: 'SRL England', market: 'ou15', pick: 'over', consensus: true },
  ], matches);
  assert.equal(legs.length, 1);
  assert.equal(legs[0].pick, 'over');
  const trendLegs = bookableLegs([
    { matchId: 'sr:match:1', home: 'Alpha', away: 'Beta', market: '1x2', pick: 'home', consensus: false, odds: 1.76 },
  ], matches);
  assert.equal(trendLegs.length, 1);
  assert.equal(trendLegs[0].market, 'ou15');
  assert.ok(trendLegs[0].odds <= 1.42);

  const jobs = catalogBetminesJobs({
    consensusMarket: { week: [{ dateKey: '2099-01-01', matchId: 'sr:match:1', home: 'Alpha', away: 'Beta', market: 'ou15', pick: 'over', consensus: true, odds: 1.28, kickoff: '2099-01-01T15:00:00.000Z' }] },
    tabs: {},
  }, matches, { now: new Date('2099-01-01T08:00:00.000Z') });
  assert.ok(jobs.some((job) => job.id === 'betmines-consensus-today'));
  assert.ok(jobs.every((job) => (job.legs || []).length <= 10));
});
