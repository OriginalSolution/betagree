import { decodeHtml, fetchText } from '../lib/http.mjs';

export const sourceId = 'sportytrader';
export const meta = {
  id: 'sportytrader',
  name: 'SportyTrader',
  category: 'editorial',
  weight: 1.0,
};
export const pull = pullSportyTrader;


const URLS = [
  'https://www.sportytrader.com/en/betting-tips/football/',
  'https://www.sportytrader.com/en/predictions/football/',
  'https://www.sportytrader.com/betting-tips/football/',
];

export async function pullSportyTrader() {
  const errors = [];
  for (const url of URLS) {
    try {
      const html = await fetchText(url, { retries: 0, timeoutMs: 15000 });
      const fixtures = parseSportyTrader(html);
      if (fixtures.length) return { source: sourceId, fixtures };
      errors.push(`${url}: parsed 0 fixtures`);
    } catch (error) {
      errors.push(`${url}: ${error.message}`);
    }
  }
  throw new Error(errors[0] || 'SportyTrader unavailable');
}

export function parseSportyTrader(html) {
  const fixtures = [];
  const cards = String(html).split(/class="[^"]*(?:tip|match|prono)[^"]*"/i).slice(1);
  for (const card of cards) {
    const text = decodeHtml(card);
    const teams = text.match(/([A-Za-z0-9 .'-]{3,40})\s+(?:vs?\.?|-)\s+([A-Za-z0-9 .'-]{3,40})/);
    if (!teams) continue;
    const pick = /draw/i.test(text) ? 'draw' : null;
    fixtures.push({
      home: teams[1].trim(),
      away: teams[2].trim(),
      kickoff: null,
      league: null,
      markets: pick ? { '1x2': { pick, probability: 0.55 } } : {},
    });
  }
  return fixtures.filter((row) => row.home && row.away);
}
