import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml, stripTags } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = { id: 'sporticos', name: 'Sporticos', category: 'statistical model', weight: 1.0 };

export async function pull() {
  const html = await fetchRemote('https://sporticos.com/en-gb/predictions');
  const fixtures = parseSporticos(html);
  if (!fixtures.length) throw new Error('Sporticos returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseSporticos(html) {
  const fixtures = [];
  for (const row of String(html).split(/href="\/en-gb\/match\//i).slice(1)) {
    const teams = [...row.matchAll(/<div>([^<]+)<\/div>/g)].map((m) => decodeHtml(m[1])).filter((name) => name && !/^\d/.test(name));
    const badges = [...row.matchAll(/text-nowrap">(?:<!--\[-->)?(?:<!--\]-->)?(?:<!--\[-->)?([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const percents = [...row.matchAll(/text-secondary">(\d+)%/g)].map((m) => Number(m[1]));
    if (teams.length < 2) continue;
    const markets = {};
    if (badges[0]) Object.assign(markets, marketFromPick(badges[0], (percents[0] || 58) / 100));
    if (/yes|no/i.test(badges[2] || '')) markets.btts = { pick: /yes/i.test(badges[2]) ? 'yes' : 'no', probability: (percents[2] || 58) / 100 };
    if (/over|under/i.test(badges[1] || '')) markets.ou25 = { pick: /over/i.test(badges[1]) ? 'over' : 'under', probability: (percents[1] || 58) / 100 };
    const parsed = fixture(teams[0], teams[1], null, markets);
    if (parsed) fixtures.push(parsed);
  }
  void stripTags;
  return fixtures;
}
