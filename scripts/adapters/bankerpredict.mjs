import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml, stripTags } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = { id: 'bankerpredict', name: 'BankerPredict', category: 'editorial', weight: 0.9 };

export async function pull() {
  const html = await fetchRemote('https://bankerpredict.com/');
  const fixtures = parseBanker(html);
  if (!fixtures.length) throw new Error('BankerPredict returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseBanker(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const text = stripTags(row);
    const teams = text.match(/([A-Za-z0-9 .'-]{3,40})\s+VS\s+([A-Za-z0-9 .'-]{3,40})/i);
    const tip = text.match(/HOME \(1\)|AWAY \(2\)|DRAW|OVER 2\.5|UNDER 2\.5/i)?.[0];
    if (!teams || !tip) continue;
    const mapped = /HOME/i.test(tip) ? '1' : /AWAY/i.test(tip) ? '2' : tip;
    const parsed = fixture(decodeHtml(teams[1]), decodeHtml(teams[2]), null, marketFromPick(mapped));
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
