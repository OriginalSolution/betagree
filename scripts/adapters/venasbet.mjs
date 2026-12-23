import { pageAdapter } from './page.mjs';
import { decodeHtml } from '../lib/http.mjs';
import { marketsFromTip, pctNum, textOf } from '../lib/htmlparse.mjs';
import { fixture } from '../lib/picks.mjs';

export const meta = { id: 'venasbet', name: 'VenasBet', category: 'editorial', weight: 0.9 };

export const pull = pageAdapter(
  meta,
  ['https://venasbet.com/double-chance-predictions-today', 'https://venasbet.com/over-2-5-goals-prediction'],
  parseVenasbet,
  { timeoutMs: 12000, retries: 1 },
);

export function parseVenasbet(html) {
  const fixtures = [];
  const decoded = decodeHtml(String(html).replace(/&quot;/g, '"'));
  for (const match of decoded.matchAll(/"home_name"\s*:\s*"([^"]+)"\s*,\s*"away_name"\s*:\s*"([^"]+)"[\s\S]{0,400}?"tip"\s*:\s*"([^"]+)"/g)) {
    const parsed = fixture(match[1], match[2], null, marketsFromTip(match[3], match[1], match[2]));
    if (parsed) fixtures.push(parsed);
  }
  if (fixtures.length) return fixtures;
  const blocks = String(html).split(/soccer\/prediction\//i).slice(1);
  for (const block of blocks) {
    const names = [...block.matchAll(/truncate[^>]*>\s*([^<]{2,50})</g)].map((m) => decodeHtml(m[1])).filter(Boolean);
    const text = textOf(block);
    const tip = text.match(/TIPS\s+([A-Z0-9xX.+\/ ]{1,16})/)?.[1];
    const prob = pctNum(text.match(/(\d+)\s*%/)?.[1]);
    if (names.length < 2 || !tip) continue;
    const parsed = fixture(names[0], names[1], null, marketsFromTip(tip, names[0], names[1], prob || 0.58));
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
