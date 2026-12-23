const SPORTY_SHARE = 'https://www.sportybet.com/api/gh/orders/share';
const SRL_TOKEN = /\bsrl\b/i;
const SIMULATED_REALITY = /simulated\s+reality/i;

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/api/gh/orders/share') {
      return cors(json({ error: 'POST /api/gh/orders/share only' }, 404));
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return cors(json({ error: 'JSON body required' }, 400));
    }

    if (containsSrl(body)) {
      return cors(json({ error: 'Simulated Reality League selections are not allowed' }, 400));
    }

    const selections = Array.isArray(body?.selections) ? body.selections : [];
    if (!selections.length) return cors(json({ error: 'selections required' }, 400));
    for (const row of selections) {
      if (!row?.eventId || !row?.marketId || !row?.outcomeId) {
        return cors(json({ error: 'each selection needs eventId, marketId, and outcomeId' }, 400));
      }
    }

    const upstream = await fetch(SPORTY_SHARE, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Origin: 'https://www.sportybet.com',
        Referer: 'https://www.sportybet.com/gh/',
      },
      body: JSON.stringify({
        selections: selections.map((row) => ({
          eventId: row.eventId,
          marketId: String(row.marketId),
          specifier: row.specifier ?? null,
          outcomeId: String(row.outcomeId),
        })),
      }),
    });

    const text = await upstream.text();
    return cors(new Response(text, {
      status: upstream.status,
      headers: { 'Content-Type': upstream.headers.get('Content-Type') || 'application/json' },
    }));
  },
};

function containsSrl(value) {
  const text = JSON.stringify(value || {});
  return SRL_TOKEN.test(text) || SIMULATED_REALITY.test(text);
}

function json(payload, status) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function cors(response) {
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Accept, Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  return new Response(response.body, { status: response.status, headers });
}
