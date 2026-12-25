import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_TIMEOUT_MS,
  BOOKING_WAKE_MESSAGE,
  DEFAULT_SPORTYBET_SHARE_URL,
  MAX_CUSTOM_SLIP_LEGS,
  bookSportyBet,
  bookingEndpoint,
  bookingFailureMessage,
  customSlipSelections,
  parseSharePayload,
  resolveBookingProxyUrl,
  sportyShareUrl,
} from './custom-booking.mjs';

function leg(extra = {}) {
  return {
    id: extra.id || 'sr:match:1',
    matchId: extra.matchId || extra.id || 'sr:match:1',
    home: extra.home || 'Al Ahly',
    away: extra.away || 'Zamalek',
    league: extra.league || 'Egypt',
    kickoff: extra.kickoff || '2099-12-23T18:00:00.000Z',
    pick: extra.pick || 'Home win',
    opponent: extra.away || 'Zamalek',
    market: extra.market || '1x2',
    marketLabel: extra.marketLabel || 'Home Win',
    label: extra.label || extra.pick || 'Home win',
    odds: extra.odds || 1.35,
    chance: 0.6,
    agreement: 0.8,
    sources: 6,
    agreeing: 5,
    booking: extra.booking === undefined ? {
      eventId: extra.eventId || extra.id || 'sr:match:1',
      marketId: extra.marketId || '1',
      specifier: extra.specifier ?? null,
      outcomeId: extra.outcomeId || '1',
    } : extra.booking,
  };
}

test('defaults the custom slip proxy to the Render share relay', () => {
  assert.equal(resolveBookingProxyUrl(''), DEFAULT_SPORTYBET_SHARE_URL);
  assert.equal(resolveBookingProxyUrl(undefined), DEFAULT_SPORTYBET_SHARE_URL);
  assert.equal(bookingEndpoint(''), DEFAULT_SPORTYBET_SHARE_URL);
  assert.equal(bookingEndpoint(DEFAULT_SPORTYBET_SHARE_URL), DEFAULT_SPORTYBET_SHARE_URL);
  assert.equal(BOOKING_TIMEOUT_MS, 25_000);
});

test('lets VITE_SPORTYBET_PROXY_URL override the default relay', () => {
  const worker = 'https://betagree-sportybet-proxy.example.workers.dev';
  assert.equal(resolveBookingProxyUrl(worker), worker);
  assert.equal(bookingEndpoint(worker), `${worker}/api/gh/orders/share`);
  assert.equal(
    bookingEndpoint('https://p2u-relay-c0mn.onrender.com/sportybet/share'),
    'https://p2u-relay-c0mn.onrender.com/sportybet/share',
  );
});

test('builds SportyBet GH selections and caps custom slips at 50 legs', () => {
  const selections = customSlipSelections([
    leg({ specifier: 'total=2.5', marketId: '18', outcomeId: '13' }),
  ]);
  assert.deepEqual(selections, [{
    eventId: 'sr:match:1',
    marketId: '18',
    specifier: 'total=2.5',
    outcomeId: '13',
  }]);
  assert.equal(MAX_CUSTOM_SLIP_LEGS, 50);
  const tooMany = Array.from({ length: 51 }, (_, i) => leg({ id: `sr:match:${i + 1}`, eventId: `sr:match:${i + 1}` }));
  assert.throws(() => customSlipSelections(tooMany), /at most 50 legs/);
});

test('strips kicked-off custom slip legs before booking', () => {
  const now = Date.parse('2026-12-25T18:00:00.000Z');
  const selections = customSlipSelections([
    leg({ id: 'sr:match:old', eventId: 'sr:match:old', kickoff: '2026-12-25T17:50:00.000Z' }),
    leg({ id: 'sr:match:soon', eventId: 'sr:match:soon', kickoff: '2026-12-25T18:03:00.000Z' }),
    leg({ id: 'sr:match:live', eventId: 'sr:match:live', kickoff: '2026-12-25T19:00:00.000Z' }),
  ], { now });
  assert.deepEqual(selections.map((row) => row.eventId), ['sr:match:live']);
});

test('rejects SRL and BTTS No / NG custom slip legs', () => {
  assert.throws(
    () => customSlipSelections([leg({ league: 'Simulated Reality League', home: 'Arsenal SRL', away: 'Chelsea SRL' })]),
    /Simulated Reality League/,
  );
  assert.throws(
    () => customSlipSelections([leg({ market: 'btts', pick: 'no', label: 'BTTS No', marketLabel: 'BTTS' })]),
    /BTTS No \/ NG/,
  );
});

test('parses shareCode, code, loadUrl, and nested data.shareCode', () => {
  assert.deepEqual(parseSharePayload({ shareCode: 'LIVE1' }), {
    code: 'LIVE1',
    loadUrl: sportyShareUrl('LIVE1'),
  });
  assert.deepEqual(parseSharePayload({ code: 'LIVE2', loadUrl: 'https://www.sportybet.com/gh/?shareCode=LIVE2' }), {
    code: 'LIVE2',
    loadUrl: 'https://www.sportybet.com/gh/?shareCode=LIVE2',
  });
  assert.deepEqual(parseSharePayload({ data: { shareCode: 'LIVE3' } }), {
    code: 'LIVE3',
    loadUrl: sportyShareUrl('LIVE3'),
  });
  assert.equal(parseSharePayload({ error: 'nope' }), null);
});

test('maps network and cold-start failures to the friendly wake-up message', () => {
  assert.equal(bookingFailureMessage(new Error('Failed to fetch')), BOOKING_WAKE_MESSAGE);
  assert.equal(bookingFailureMessage(new Error('The operation was aborted.')), BOOKING_WAKE_MESSAGE);
  assert.match(BOOKING_WAKE_MESSAGE, /waking up/);
  assert.equal(bookingFailureMessage(new Error('Simulated Reality League picks cannot be booked.')), 'Simulated Reality League picks cannot be booked.');
});

test('books through the default relay with country gh and reads the live share code', async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify({
      shareCode: 'GHCODE',
      code: 'GHCODE',
      loadUrl: 'https://www.sportybet.com/gh/?shareCode=GHCODE',
      data: { shareCode: 'GHCODE' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const result = await bookSportyBet([leg()]);
    assert.equal(result.code, 'GHCODE');
    assert.equal(result.loadUrl, 'https://www.sportybet.com/gh/?shareCode=GHCODE');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, DEFAULT_SPORTYBET_SHARE_URL);
    assert.equal(calls[0].init.method, 'POST');
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      country: 'gh',
      selections: [{ eventId: 'sr:match:1', marketId: '1', specifier: null, outcomeId: '1' }],
    });
  } finally {
    globalThis.fetch = original;
  }
});

test('turns a relay network error into the wake-up fallback message', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch');
  };
  try {
    await assert.rejects(() => bookSportyBet([leg()]), (error) => {
      assert.equal(error.message, BOOKING_WAKE_MESSAGE);
      return true;
    });
  } finally {
    globalThis.fetch = original;
  }
});
