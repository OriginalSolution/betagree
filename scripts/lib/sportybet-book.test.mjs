import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_KICKOFF_BUFFER_MS,
  bookFeed,
  buildFeedCatalog,
  filterLiveBookableLegs,
  isLiveBookableKickoff,
  isRejectedSelectionError,
} from './sportybet-book.mjs';

function leg(extra = {}) {
  return {
    matchId: extra.eventId || 'sr:match:1',
    eventId: extra.eventId || 'sr:match:1',
    marketId: extra.marketId || '1',
    specifier: extra.specifier ?? null,
    outcomeId: extra.outcomeId || '1',
    home: extra.home || 'Alpha',
    away: extra.away || 'Beta',
    league: extra.league || 'Test',
    kickoff: extra.kickoff || '2099-12-23T18:00:00.000Z',
    market: '1x2',
    pick: 'home',
    label: 'Home win',
    odds: extra.odds || 1.35,
    sources: 4,
    agreeing: 3,
  };
}

function match(extra = {}) {
  const id = extra.id || 'sr:match:1';
  return {
    id,
    home: extra.home || 'Alpha',
    away: extra.away || 'Beta',
    league: extra.league || 'Test League',
    kickoff: extra.kickoff || '2099-12-23T18:00:00.000Z',
    odds: { homeWin: 1.35, draw: 3.6, awayWin: 4.8 },
    sourceCount: 4,
    markets: {
      '1x2': {
        market: '1x2',
        pick: 'home',
        label: 'Home win',
        agreement: 0.86,
        agreeing: 5,
        sources: 6,
        blendedPick: 0.7,
        sportyOdds: 1.35,
        booking: { eventId: id, marketId: '1', specifier: null, outcomeId: '1' },
      },
    },
    top: {
      market: '1x2',
      pick: 'home',
      label: 'Home win',
      agreement: 0.86,
      agreeing: 5,
      sources: 6,
      blendedPick: 0.7,
      sportyOdds: 1.35,
      booking: { eventId: id, marketId: '1', specifier: null, outcomeId: '1' },
    },
    selections: { '1x2': { outcomes: { home: { odds: 1.35 } } } },
  };
}

test('strips kicked-off and soon-to-start legs before SportyBet booking', () => {
  const now = Date.parse('2026-12-25T18:00:00.000Z');
  assert.equal(isLiveBookableKickoff('2026-12-25T17:59:00.000Z', now), false);
  assert.equal(isLiveBookableKickoff('2026-12-25T18:04:00.000Z', now), false);
  assert.equal(isLiveBookableKickoff('2026-12-25T18:06:00.000Z', now), true);
  assert.equal(BOOKING_KICKOFF_BUFFER_MS, 5 * 60 * 1000);

  const kept = filterLiveBookableLegs([
    leg({ eventId: 'sr:match:old', kickoff: '2026-12-25T17:50:00.000Z' }),
    leg({ eventId: 'sr:match:soon', kickoff: '2026-12-25T18:03:00.000Z' }),
    leg({ eventId: 'sr:match:live', kickoff: '2026-12-25T19:00:00.000Z' }),
  ], { now });
  assert.deepEqual(kept.map((row) => row.eventId), ['sr:match:live']);

  const catalog = buildFeedCatalog([
    match({ id: 'sr:match:old', kickoff: '2026-12-25T17:50:00.000Z' }),
    match({ id: 'sr:match:soon', kickoff: '2026-12-25T18:03:00.000Z' }),
    match({ id: 'sr:match:live', kickoff: '2026-12-25T19:00:00.000Z' }),
  ], { now: new Date(now) });
  assert.deepEqual(catalog.full.legs.map((row) => row.eventId), ['sr:match:live']);
});

test('retries transient SportyBet booking failures with exponential backoff', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls < 3) throw new TypeError('fetch failed');
    return new Response(JSON.stringify({ bizCode: 10000, data: { shareCode: 'RETRY1' } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const booked = await bookFeed({ id: 'full', label: 'Full', legs: [leg()] });
    assert.equal(booked.code, 'RETRY1');
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = original;
  }
});

test('drops a SportyBet-rejected leg and rebooks the remaining valid selections', async () => {
  const original = globalThis.fetch;
  const bodies = [];
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    bodies.push(body.selections.map((row) => row.eventId));
    const ids = body.selections.map((row) => row.eventId);
    if (ids.includes('sr:match:dead')) {
      return new Response(JSON.stringify({
        bizCode: 19000,
        message: 'invalid event sr:match:dead',
        invalidSelections: [{ eventId: 'sr:match:dead' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ bizCode: 10000, data: { shareCode: 'KEEP2' } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const booked = await bookFeed({
      id: 'full',
      label: 'Full',
      maxLegs: 50,
      legs: [
        leg({ eventId: 'sr:match:ok1' }),
        leg({ eventId: 'sr:match:dead' }),
        leg({ eventId: 'sr:match:ok2' }),
      ],
    });
    assert.equal(booked.code, 'KEEP2');
    assert.deepEqual(booked.legs.map((row) => row.eventId), ['sr:match:ok1', 'sr:match:ok2']);
    assert.ok(bodies.some((ids) => ids.includes('sr:match:dead')));
    assert.ok(bodies.some((ids) => ids.length === 2 && !ids.includes('sr:match:dead')));
  } finally {
    globalThis.fetch = original;
  }
});

test('treats bizCode 19000 as a rejected-selection error', () => {
  const error = Object.assign(new Error('bizCode 19000'), { bizCode: 19000, payload: { bizCode: 19000 } });
  assert.equal(isRejectedSelectionError(error), true);
  assert.equal(isRejectedSelectionError(new Error('SportyBet rate limited')), false);
});
