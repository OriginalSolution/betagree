import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml, stripTags } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = { id: 'betwizad', name: 'Betwizad', category: 'statistical model', weight: 1.0 };

export async function pull() {
  const html = await fetchRemote('https://betwizad.com/');
  const fixtures = parseBetwizad(html);
  if (!fixtures.length) throw new Error('Betwizad returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseBetwizad(html) {
  const fixtures = [];
  const text = stripTags(html);
  const re = /(\d{1,2}:\d{2})\s+([A-Za-z0-9 .'-]{3,40})\s*:?\s*([A-Za-z0-9 .'-]{3,40})\s+(1|X|2|1X|X2|12)\b/g;
  let match;
  while ((match = re.exec(text))) {
    const markets = marketFromPick(match[4]);
    const parsed = fixture(decodeHtml(match[2]).replace(/\.\.\.$/, ''), decodeHtml(match[3]), null, markets);
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
