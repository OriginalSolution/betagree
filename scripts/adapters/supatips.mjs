import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = { id: 'supatips', name: 'Supatips', category: 'editorial', weight: 0.9 };

export async function pull() {
  const html = await fetchRemote('https://www.supatips.com/');
  const fixtures = parseSupatips(html);
  if (!fixtures.length) throw new Error('Supatips returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseSupatips(html) {
  const fixtures = [];
  for (const match of String(html).matchAll(/aria-label="([^"]+)"/g)) {
    const label = decodeHtml(match[1]);
    const parts = label.match(/^(.+?) vs (.+?) – (.+?) tip$/i);
    if (!parts) continue;
    const pct = Number(label.match(/(\d+)%/)?.[1]);
    const parsed = fixture(parts[1], parts[2], null, marketFromPick(parts[3], Number.isFinite(pct) ? pct / 100 : 0.58));
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
