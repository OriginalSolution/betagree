import { fetchRemote } from '../lib/remote.mjs';
import { stripTags } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = { id: 'venasbet', name: 'VenasBet', category: 'editorial', weight: 0.9 };

export async function pull() {
  const html = await fetchRemote('https://venasbet.com/');
  const fixtures = parseVenasbet(html);
  if (!fixtures.length) throw new Error('VenasBet returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseVenasbet(html) {
  const fixtures = [];
  const text = stripTags(html);
  const re = /([A-Za-z0-9 .'-]{3,40})\s+vs\s+([A-Za-z0-9 .'-]{3,40})[\s\S]{0,60}?(\d+)%/gi;
  let match;
  while ((match = re.exec(text))) {
    const parsed = fixture(match[1], match[2], null, marketFromPick('1', Number(match[3]) / 100));
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
