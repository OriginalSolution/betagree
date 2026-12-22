import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml, stripTags } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = { id: 'betsloaded', name: 'Betsloaded', category: 'editorial', weight: 0.9 };

export async function pull() {
  const html = await fetchRemote('https://www.betsloaded.com/');
  const fixtures = parseBetsloaded(html);
  if (!fixtures.length) throw new Error('Betsloaded returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseBetsloaded(html) {
  const fixtures = [];
  const text = stripTags(html);
  const re = /([A-Za-z0-9 .'-]{3,40})\s+Today\s+\d{1,2}:\d{2}\s+([A-Za-z0-9 .'-]{3,40})[\s\S]{0,80}?Predictions\s+([^V]{3,40})/g;
  let match;
  while ((match = re.exec(text))) {
    const parsed = fixture(decodeHtml(match[1]), decodeHtml(match[2]), null, marketFromPick(match[3]));
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
