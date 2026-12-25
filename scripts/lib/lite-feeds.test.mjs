import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLiteFeeds, FEEDS_LITE_MAX_BYTES, HIGH_ODDS_INTEL_MAX_BYTES } from './lite-feeds.mjs';

test('builds lightweight syndication feeds without SRL or NG legs', () => {
  const consensus = {
    fetchedAt: '2026-12-23T12:00:00.000Z',
    registeredSources: 10,
    liveSources: 8,
    matches: [
      {
        id: 'sr:match:1',
        home: 'Al Ahly',
        away: 'Zamalek',
        league: 'Egypt',
        kickoff: '2026-12-23T18:00:00.000Z',
        top: { market: 'btts', pick: 'yes', label: 'BTTS Yes', sportyOdds: 1.35, agreeing: 6, sources: 7, agreement: 0.86 },
        marketInvestigation: { triggered: true, verdict: 'value', headline: 'Clean Value', reasons: ['Form holds'], triggerReasons: ['high_odds'] },
      },
      {
        id: 'srl',
        home: 'Arsenal SRL',
        away: 'Chelsea SRL',
        league: 'Simulated Reality League',
        kickoff: '2026-12-23T18:00:00.000Z',
        top: { market: '1x2', pick: 'home', label: 'Home win', sportyOdds: 1.7 },
      },
    ],
    bookedFeeds: {
      full: {
        code: 'FULL1',
        loadUrl: 'https://www.sportybet.com/gh/?shareCode=FULL1',
        variants: {
          market: {
            code: 'FULL1',
            legs: [
              { matchId: 'sr:match:1', home: 'Al Ahly', away: 'Zamalek', league: 'Egypt', kickoff: '2026-12-23T18:00:00.000Z', market: 'btts', pick: 'yes', label: 'BTTS Yes', odds: 1.35, blendedPick: 0.61, agreeing: 6, sources: 7 },
              { matchId: 'sr:match:1', home: 'Al Ahly', away: 'Zamalek', market: 'btts', pick: 'no', label: 'BTTS No', odds: 1.9 },
              { matchId: 'srl', home: 'Arsenal SRL', away: 'Chelsea SRL', league: 'Simulated Reality League', market: '1x2', pick: 'home', label: 'Home win', odds: 1.7 },
            ],
          },
        },
      },
      'market-btts': {
        variants: {
          market: {
            code: 'BTTS1',
            legs: [{ matchId: 'sr:match:1', home: 'Al Ahly', away: 'Zamalek', market: 'btts', pick: 'yes', label: 'BTTS Yes', odds: 1.35, agreeing: 6, sources: 7 }],
          },
        },
      },
    },
  };
  const { feeds, intel } = buildLiteFeeds(consensus);
  assert.equal(feeds.rules.noSrl, true);
  assert.equal(feeds.rules.noNg, true);
  assert.equal(feeds.rules.maxOdds, 1.42);
  assert.equal(feeds.fullModes.market.legs[0].agreeCount, 6);
  assert.equal(feeds.fullModes.market.legs[0].totalSources, 7);
  assert.equal(feeds.fullModes.market.legs.length, 1);
  assert.equal(feeds.fullModes.market.legs[0].pick, 'BTTS Yes');
  assert.equal(feeds.markets.btts.modes.market.code, 'BTTS1');
  assert.equal(intel.summary.verifiedValue, 1);
  assert.ok(Buffer.byteLength(JSON.stringify(feeds)) < FEEDS_LITE_MAX_BYTES);
  assert.ok(Buffer.byteLength(JSON.stringify(intel)) < HIGH_ODDS_INTEL_MAX_BYTES);
});
