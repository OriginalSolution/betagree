import { fetchRemote } from '../lib/remote.mjs';
import { stripTags } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = { id: 'stakegains', name: 'Stakegains', category: 'editorial', weight: 0.9 };

export async function pull() {
  const html = await fetchRemote('https://stakegains.com/');
  const fixtures = parseStakegains(html);
  if (!fixtures.length) throw new Error('Stakegains returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseStakegains(html) {
  const fixtures = [];
  const text = stripTags(html);
  const re = /(?:\d{1,2}:\d{2}\s+)?([A-Za-z][A-Za-z0-9 .'-]{2,40}?)\s+(?:[WDL-]\s+){0,6}([A-Za-z][A-Za-z0-9 .'-]{2,40}?)\s+(?:[WDL-]\s+){0,6}Odds\s+[\d.]+\s+Tip\s+(1X|X2|12|1|X|2|Over 2\.5|Under 2\.5|Over 1\.5)/g;
  let match;
  while ((match = re.exec(text))) {
    const parsed = fixture(match[1], match[2], null, marketFromPick(match[3]));
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
