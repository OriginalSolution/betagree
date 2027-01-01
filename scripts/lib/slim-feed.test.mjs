import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConsensusBootFeed,
  hydrateConsensusFeed,
  slimBookedFeedsPayload,
  slimConsensusFeed,
  slimTrackRecordFeed,
  pruneUpcomingMatches,
} from './slim-feed.mjs';
import {
  CONSENSUS_BOOT_MAX_BYTES,
  CONSENSUS_INSTANT_BOOT_MAX_BYTES,
  CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES,
  CONSENSUS_INSTANT_BOOT_TARGET_BYTES,
  CONSENSUS_INSTANT_BOOT_TARGET_GZIP_BYTES,
  TRACK_RECORD_MAX_BYTES,
  byteLength,
  gzipLength,
} from './payload-budget.mjs';

const kickoff = new Date(Date.now() + 6 * 3600000).toISOString();

function sampleMatch(overrides = {}) {
  return {
    id: 'sr:match:1',
    home: 'Al Ahly',
    away: 'Zamalek',
    league: 'Egypt',
    kickoff,
    odds: { homeWin: 1.4, bttsYes: 1.7, unusedCombo: 9.9 },
    sourceCount: 4,
    formDna: {
      available: true,
      home: { played: 8, last5: 'WWDLW', last10: 'WWDLWWDLWW', ppg: 2.1, gfPg: 1.8, gaPg: 0.7, ftsRate: 0.12, home: { played: 8 } },
      away: { played: 8, last5: 'LDLWD', last10: 'LDLWDLDLWD', ppg: 1.1, gfPg: 1.0, gaPg: 1.4, ftsRate: 0.38 },
    },
    dnaDecision: { consensus: '4/4 sources · 100% consensus', agreeing: 4, sources: 4, form: 'WWDLW vs LDLWD', fts: 'FTS 12% vs 38%', reasons: ['Form holds'], xg: { available: false } },
    leagueGoalBenchmark: { league: 'Egypt', sample: 12, sufficient: true, matchGoals: 2.4, leagueAvgGoals: 2.1, matchFts: 0.2, leagueAvgFts: 0.25, matchForm: 1.6, leagueAvgForm: 1.4 },
    markets: {
      '1x2': {
        market: '1x2', pick: 'home', label: 'Home win', agreement: 1, agreeing: 4, sources: 4, blendedPick: 0.62, sportyOdds: 1.4, valueEdge: 0.02,
        booking: { eventId: 'sr:match:1', marketId: '1', specifier: null, outcomeId: '1' },
        breakdown: [{ source: 'espn', name: 'ESPN', pick: 'home', label: 'Home win', probability: 0.61, probs: { home: 0.61, draw: 0.22, away: 0.17 } }],
      },
      btts: {
        market: 'btts', pick: 'yes', label: 'BTTS Yes', agreement: 0.8, agreeing: 4, sources: 5, blendedPick: 0.58, sportyOdds: 1.7,
        booking: { eventId: 'sr:match:1', marketId: '29', specifier: null, outcomeId: '74' },
        breakdown: [{ source: 'pinnacle', name: 'Pinnacle', pick: 'yes', label: 'BTTS Yes', probability: 0.55 }],
      },
      ht1x2: {
        market: 'ht1x2', pick: 'home', label: 'HT Home Win', agreement: 0.7, agreeing: 3, sources: 4, blendedPick: 0.5, sportyOdds: 1.9,
        oddsException: { isException: true, odds: 1.9, cap: 1.42, headline: '>1.42 Exception', reasons: ['Consensus 3/4', 'Form DNA holds'] },
      },
    },
    top: { market: '1x2', pick: 'home', label: 'Home win', agreeing: 4, sources: 4, agreement: 1, sportyOdds: 1.4, blendedPick: 0.62, booking: { eventId: 'sr:match:1', marketId: '1', specifier: null, outcomeId: '1' } },
    ...overrides,
  };
}

test('prunes SRL and long-finished fixtures from the public board', () => {
  const rows = pruneUpcomingMatches([
    sampleMatch(),
    sampleMatch({ id: 'srl', home: 'Arsenal SRL', away: 'Chelsea SRL', league: 'Simulated Reality League' }),
    sampleMatch({ id: 'old', kickoff: '2020-01-01T00:00:00.000Z' }),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'sr:match:1');
});

test('slim boot feed keeps consensus counts, DNA, booking ids, and documented exceptions', () => {
  const slim = slimConsensusFeed({
    fetchedAt: '2026-12-25T12:00:00.000Z',
    sources: { espn: { name: 'ESPN', ok: true, count: 10, ms: 12, error: null } },
    matches: [sampleMatch()],
    bookedFeeds: {
      full: {
        id: 'full',
        code: 'ABC123',
        loadUrl: 'https://www.sportybet.com/gh/?shareCode=ABC123',
        legCount: 1,
        legs: [{ matchId: 'sr:match:1', home: 'Al Ahly', away: 'Zamalek', market: '1x2', pick: 'home', label: 'Home win', odds: 1.4, agreeing: 4, sources: 4, eventId: 'sr:match:1', marketId: '1', specifier: null, outcomeId: '1' }],
        variants: { market: { code: 'ABC123', legs: [{ matchId: 'sr:match:1' }] } },
      },
    },
    leagueBaselines: { Egypt: { league: 'Egypt', sample: 12, sufficient: true } },
    rules: { maxOdds: 1.42 },
    automation: { mode: 'autonomous', cadenceHours: 1, lastAutoRunAt: '2026-12-25T12:00:00.000Z', slipsBooked: 12, slipsAttempted: 14, liveSources: 200, totalSources: 236 },
  });
  const match = slim.matches[0];
  assert.equal(match.top.agreeing, 4);
  assert.equal(match.top.sources, 4);
  assert.equal(match.formDna.home.last5, 'WWDLW');
  assert.equal(match.dnaDecision.fts, 'FTS 12% vs 38%');
  assert.equal(match.leagueGoalBenchmark.leagueAvgGoals, 2.1);
  const hydrated = hydrateConsensusFeed(slim);
  assert.equal(hydrated.matches[0].markets['1x2'].booking.eventId, 'sr:match:1');
  assert.equal(hydrated.matches[0].markets['1x2'].booking.marketId, '1');
  assert.equal(hydrated.matches[0].markets['1x2'].booking.outcomeId, '1');
  assert.equal(match.markets.ht1x2, undefined);
  assert.equal(slim.automation.mode, 'autonomous');
  assert.equal(slim.automation.slipsBooked, 12);
  assert.equal(slim.bookedFeeds.full.code, 'ABC123');
  assert.equal(slim.bookedFeeds.full.legs.length, 0);
  assert.ok(byteLength(slim) < CONSENSUS_BOOT_MAX_BYTES);
});

test('hydrates extra markets, breakdowns, and SportyBet booking selections', () => {
  const slim = slimConsensusFeed({ matches: [sampleMatch()], sources: { espn: { name: 'ESPN' } } });
  const hydrated = hydrateConsensusFeed(slim, {
    markets: { matches: { 'sr:match:1': { ht1x2: { market: 'ht1x2', pick: 'home', label: 'HT Home Win', agreeing: 3, sources: 4, sportyOdds: 1.9, blendedPick: 0.5, oddsException: { isException: true, odds: 1.9, cap: 1.42, headline: '>1.42 Exception', reasons: ['Consensus 3/4'] } } } } },
    detail: { matches: { 'sr:match:1': { markets: { '1x2': { breakdown: [{ source: 'espn', pick: 'home', label: 'Home win', probability: 0.61 }], booking: { eventId: 'sr:match:1', marketId: '1', specifier: null, outcomeId: '1' } } } } } },
  });
  assert.equal(hydrated.matches[0].markets['1x2'].breakdown[0].name, 'ESPN');
  assert.equal(hydrated.matches[0].markets.ht1x2.oddsException.isException, true);
  assert.equal(hydrated.matches[0].markets.btts.booking.outcomeId, '74');
});

test('booked feed sidecar deduplicates repeated variant legs', () => {
  const packed = slimBookedFeedsPayload({
    full: {
      id: 'full',
      code: 'ABC123',
      legs: [{ matchId: 'sr:match:1', home: 'Al Ahly', away: 'Zamalek', market: '1x2', pick: 'home', label: 'Home win', odds: 1.4, agreeing: 4, sources: 4, eventId: 'sr:match:1', marketId: '1', specifier: null, outcomeId: '1' }],
      variants: {
        market: { code: 'ABC123', legs: [{ matchId: 'sr:match:1', home: 'Al Ahly', away: 'Zamalek', market: '1x2', pick: 'home', label: 'Home win', odds: 1.4, agreeing: 4, sources: 4, eventId: 'sr:match:1', marketId: '1', specifier: null, outcomeId: '1' }] },
        confidence: { code: 'DEF456', legs: [{ matchId: 'sr:match:1', home: 'Al Ahly', away: 'Zamalek', market: '1x2', pick: 'home', label: 'Home win', odds: 1.4, agreeing: 4, sources: 4, eventId: 'sr:match:1', marketId: '1', specifier: null, outcomeId: '1' }] },
      },
    },
  });
  assert.equal(Object.keys(packed.legs).length, 1);
  const hydrated = hydrateConsensusFeed({ matches: [sampleMatch()], bookedFeeds: { full: { code: 'ABC123', legs: [] } } }, { bookedFeeds: packed });
  assert.equal(hydrated.bookedFeeds.full.variants.market.legs[0].outcomeId, '1');
  assert.equal(hydrated.bookedFeeds.full.variants.confidence.legs[0].agreeing, 4);
});

test('instant boot feed keeps the soonest consensus matches and stays inside the mobile budget', () => {
  const matches = Array.from({ length: 160 }, (_, index) => sampleMatch({
    id: `sr:match:${index + 1}`,
    home: `Home ${index + 1}`,
    away: `Away ${index + 1}`,
    kickoff: new Date(Date.now() + (index + 1) * 3600000).toISOString(),
    sourceCount: 4 + (index % 3),
  }));
  const slim = slimConsensusFeed({
    fetchedAt: '2026-12-25T12:00:00.000Z',
    sources: { espn: { name: 'ESPN', category: 'statistical model', ok: true, count: 10, weight: 1.05, graded: 20, hitRate: 0.6, ms: 12, error: null } },
    matches,
    bookedFeeds: {
      full: {
        id: 'full',
        code: 'ABC123',
        loadUrl: 'https://www.sportybet.com/gh/?shareCode=ABC123',
        legCount: 1,
        legs: [{ matchId: 'sr:match:1', home: 'Home 1', away: 'Away 1', market: '1x2', pick: 'home', odds: 1.4 }],
        variants: { market: { code: 'ABC123', loadUrl: 'https://www.sportybet.com/gh/?shareCode=ABC123', legs: [{ matchId: 'sr:match:1' }] } },
      },
    },
    leagueBaselines: { Egypt: { league: 'Egypt', sample: 12, sufficient: true } },
    rules: { maxOdds: 1.42, consensusFirst: true, noSrl: true, noNg: true },
    automation: { mode: 'autonomous', cadenceHours: 1, lastAutoRunAt: '2026-12-25T12:00:00.000Z', slipsBooked: 12, slipsAttempted: 14, liveSources: 200, totalSources: 236 },
  });
  const boot = buildConsensusBootFeed(slim);
  assert.equal(boot.boot, true);
  assert.ok(boot.matches.length >= 80);
  assert.ok(boot.matches.length <= 120);
  assert.equal(boot.matches[0].id, 'sr:match:1');
  assert.equal(boot.matches[0].top.agreeing, 4);
  assert.equal(boot.matches[0].formDna.home.last5, 'WWDLW');
  assert.equal(boot.matches[0].dnaDecision.fts, 'FTS 12% vs 38%');
  assert.equal(boot.matches[0].leagueGoalBenchmark.leagueAvgGoals, 2.1);
  assert.equal(boot.bookedFeeds.full.code, 'ABC123');
  assert.equal(boot.bookedFeeds.full.legs, undefined);
  assert.equal(boot.automation.mode, 'autonomous');
  assert.equal(boot.rules.maxOdds, 1.42);
  assert.equal(boot.sources.espn.hitRate, 0.6);
  assert.ok(byteLength(boot) <= CONSENSUS_INSTANT_BOOT_TARGET_BYTES);
  assert.ok(gzipLength(boot) <= CONSENSUS_INSTANT_BOOT_TARGET_GZIP_BYTES);
  assert.ok(byteLength(boot) <= CONSENSUS_INSTANT_BOOT_MAX_BYTES);
  const hydrated = hydrateConsensusFeed(boot);
  assert.equal(hydrated.matches[0].markets['1x2'].booking.eventId, 'sr:match:1');
});

test('instant boot keeps BetMines boards and consensus tiers inside the boot budget', () => {
  const kickoff = new Date(Date.now() + 2 * 3600000).toISOString();
  const matches = Array.from({ length: 90 }, (_, index) => ({
    id: `sr:match:tier-${index}`,
    home: `Home ${index}`,
    away: `Away ${index}`,
    league: 'Premier League',
    kickoff,
    sourceCount: 6,
    odds: { homeWin: 1.4, draw: 4.2, awayWin: 7.5, over15: 1.22 },
    markets: {
      '1x2': { market: '1x2', pick: 'home', label: 'Home win', agreement: 1, agreeing: 6, sources: 6, blendedPick: 0.7, sportyOdds: 1.4, booking: { eventId: `sr:match:tier-${index}`, marketId: '1', specifier: null, outcomeId: '1' } },
      ou15: { market: 'ou15', pick: 'over', label: 'Over 1.5', agreement: 0.9, agreeing: 5, sources: 6, blendedPick: 0.74, sportyOdds: 1.22, booking: { eventId: `sr:match:tier-${index}`, marketId: '18', specifier: 'total=1.5', outcomeId: '12' } },
    },
    top: { market: '1x2', pick: 'home', label: 'Home win', agreement: 1, agreeing: 6, sources: 6, blendedPick: 0.7, sportyOdds: 1.4 },
  }));
  const bookedFeeds = Object.fromEntries(Array.from({ length: 80 }, (_, index) => [
    `consensus-tier-${index}`,
    { id: `consensus-tier-${index}`, code: `TIER${index}`, loadUrl: `https://www.sportybet.com/gh/?shareCode=TIER${index}`, legCount: 4, legs: [] },
  ]));
  const slim = slimConsensusFeed({
    fetchedAt: new Date().toISOString(),
    sources: { betmines: { name: 'BetMines', category: 'statistical model', ok: true, count: 42, weight: 1.15 } },
    matches,
    bookedFeeds,
    betminesBoards: {
      premium: true,
      reachable: true,
      consensusMarket: { today: matches.slice(0, 8).map((match) => ({ id: match.id, matchId: match.id, home: match.home, away: match.away, league: match.league, kickoff: match.kickoff, dateKey: '2099-01-01', market: 'ou15', pick: 'over', label: 'Over 1.5', odds: 1.22, score: 0.8, agreeing: 5, sources: 6, consensus: true })), week: [], days: [], rows: [] },
      tabs: { 'best-leagues': { today: [], week: [], days: [], rows: [] } },
    },
  });
  const boot = buildConsensusBootFeed(slim);
  assert.equal(boot.sources.betmines.ok, true);
  assert.ok(boot.sources.betmines.count > 0);
  assert.ok(boot.betminesBoards?.consensusMarket);
  assert.ok(boot.consensusTiers?.tiers?.length > 0);
  assert.ok(boot.consensusTiers.combined.pickCount > 0);
  assert.ok(boot.bookedFeeds['consensus-tier-0'].code);
  assert.ok(byteLength(boot) <= CONSENSUS_INSTANT_BOOT_MAX_BYTES);
  assert.ok(gzipLength(boot) <= CONSENSUS_INSTANT_BOOT_MAX_GZIP_BYTES);
});

test('public track record stays capped and under the 2 MB budget', () => {
  const settled = Array.from({ length: 5000 }, (_, index) => ({
    id: `row-${index}`,
    home: 'Home',
    away: 'Away',
    fixture: 'Home vs Away',
    kickoff: `2026-12-${String((index % 28) + 1).padStart(2, '0')}T12:00:00.000Z`,
    market: '1x2',
    marketLabel: '1X2',
    pick: 'home',
    label: 'Home win',
    source: index % 7 === 0 ? 'betagree' : 'espn',
    sourceName: index % 7 === 0 ? 'BetAgree Consensus' : 'ESPN',
    outcome: 'WON',
    finalScore: '1-0',
    scoreSource: 'espn',
    probability: 0.55,
    capturedAt: '2026-12-20T00:00:00.000Z',
    scoreSourceId: 'espn-1',
  }));
  const slim = slimTrackRecordFeed({
    schema: 'betagree.track-record.v1',
    settledCount: settled.length,
    settled,
    pending: settled.slice(0, 300).map((row) => ({ ...row, source: 'betagree' })),
    kpis: { settledConsensus: 700, pendingConsensus: 12, allTime: { hitRate: 0.6 } },
    sources: [{ id: 'espn', name: 'ESPN', graded: 20, wins: 12, losses: 8, hitRate: 0.6, roi: 0.1, weight: 1.1, baseWeight: 1, autoWeighted: true, weightBadge: 'Auto 1.10' }],
  });
  assert.ok(slim.settled.length <= 400);
  assert.ok(slim.pending.length <= 120);
  assert.equal(slim.kpis.settledConsensus, 700);
  assert.ok(slim.settledIds.length > 400);
  assert.ok(byteLength(slim) < TRACK_RECORD_MAX_BYTES);
});
