import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAutomationMeta, countBookedSlips, warmupSportyBetRelay } from './automation.mjs';
import { compactPublishedFeeds } from './slim-feed.mjs';
import { CONSENSUS_BOOT_MAX_BYTES, byteLength } from './payload-budget.mjs';

test('records autonomous booking metadata from booked slips and source health', () => {
  const meta = buildAutomationMeta({
    fetchedAt: '2026-12-25T18:00:00.000Z',
    liveSources: 202,
    registeredSources: 236,
    bookedFeeds: {
      full: {
        code: 'AAA111',
        bookedAt: '2026-12-25T18:01:00.000Z',
        variants: {
          market: { code: 'AAA111', bookedAt: '2026-12-25T18:01:00.000Z' },
          safe: { code: 'BBB222', bookedAt: '2026-12-25T18:02:00.000Z' },
        },
      },
      locks: { code: null, bookedAt: '2026-12-25T18:02:00.000Z' },
    },
  }, { now: new Date('2026-12-25T18:02:00.000Z') });

  assert.equal(meta.mode, 'autonomous');
  assert.equal(meta.cadenceHours, 1);
  assert.equal(meta.lastAutoRunAt, '2026-12-25T18:00:00.000Z');
  assert.equal(meta.nextEstimatedRunAt, '2026-12-25T19:00:00.000Z');
  assert.equal(meta.slipsBooked, 2);
  assert.equal(meta.slipsAttempted, 3);
  assert.equal(meta.liveCodes, 2);
  assert.equal(meta.liveSources, 202);
  assert.equal(meta.totalSources, 236);
  assert.equal(countBookedSlips({ full: { code: 'AAA111' } }).liveCodes, 1);
});

test('warms the SportyBet relay without throwing when the first ping fails', async () => {
  const calls = [];
  const result = await warmupSportyBetRelay({
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), method: init.method });
      if (String(url).endsWith('/health')) throw new Error('cold start');
      return new Response('ok', { status: 200 });
    },
  });
  assert.equal(result.ok, true);
  assert.equal(calls[0].url, 'https://p2u-relay-c0mn.onrender.com/health');
  assert.equal(calls[1].method, 'OPTIONS');
});

function fatMatch(index) {
  const kickoff = new Date(Date.UTC(2026, 11, 26 + Math.floor(index / 40), 12, index % 60)).toISOString();
  const blob = 'x'.repeat(1800);
  return {
    id: `sr:match:${index}`,
    home: `Home ${index} ${blob}`,
    away: `Away ${index}`,
    league: 'Heavy Weekend League',
    kickoff,
    sourceCount: 4,
    odds: { homeWin: 1.35 },
    markets: {
      '1x2': {
        market: '1x2',
        pick: 'home',
        label: 'Home win',
        agreeing: 4,
        sources: 4,
        agreement: 1,
        sportyOdds: 1.35,
        booking: { eventId: `sr:match:${index}`, marketId: '1', specifier: null, outcomeId: '1' },
        breakdown: [{ source: 'espn', name: 'ESPN', pick: 'home', label: blob, probability: 0.6 }],
      },
    },
    top: { market: '1x2', pick: 'home', label: 'Home win', agreeing: 4, sources: 4, sportyOdds: 1.35 },
  };
}

test('auto-compacts a heavy fixture slate so boot payload budgets still pass', () => {
  const matches = Array.from({ length: 220 }, (_, index) => fatMatch(index + 1));
  const feed = {
    fetchedAt: '2026-12-25T18:00:00.000Z',
    sources: { espn: { name: 'ESPN', ok: true, count: 10 } },
    matches,
    bookedFeeds: {},
  };
  const packed = compactPublishedFeeds(feed, {
    now: Date.parse('2026-12-25T12:00:00.000Z'),
    bootMaxBytes: 180_000,
    bootMaxGzipBytes: 80_000,
    detailMaxBytes: 220_000,
    minMatches: 40,
  });
  assert.ok(packed.dropped > 0);
  assert.ok(packed.boot.matches.length < matches.length);
  assert.ok(packed.boot.matches.length >= 40);
  assert.ok(byteLength(packed.boot) <= 180_000);
  assert.ok(packed.boot.matches[0].kickoff <= packed.boot.matches[packed.boot.matches.length - 1].kickoff);
  assert.ok(CONSENSUS_BOOT_MAX_BYTES > 180_000);
});
