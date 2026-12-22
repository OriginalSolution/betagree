import { fetchRemote } from '../lib/remote.mjs';
import { stripTags } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = { id: 'tips1960', name: '1960tips', category: 'editorial', weight: 0.85 };

export async function pull() {
  const html = await fetchRemote('https://www.1960tips.com/');
  const fixtures = parse1960(html);
  if (!fixtures.length) throw new Error('1960tips returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parse1960(html) {
  const fixtures = [];
  const text = stripTags(html);
  const re = /([A-Za-z0-9 .'-]{3,40})\s+vs\s+([A-Za-z0-9 .'-]{3,40})[\s\S]{0,40}?(1X|X2|12|1|X|2|Over 2\.5|Under 2\.5)/gi;
  let match;
  while ((match = re.exec(text))) {
    const parsed = fixture(match[1], match[2], null, marketFromPick(match[3]));
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
