import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml, stripTags } from '../lib/http.mjs';
import { fixture, probs1x2 } from '../lib/picks.mjs';

export const meta = {
  id: 'footballsuper',
  name: 'FootballSuper.tips',
  category: 'statistical model',
  weight: 1.0,
  sisterGroup: 'siron_apps',
};

export async function pull() {
  const html = await fetchRemote('https://www.footballsuper.tips/free-football-super-tips/');
  const fixtures = parseFootballSuper(html);
  if (!fixtures.length) throw new Error('FootballSuper.tips returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseFootballSuper(html) {
  const fixtures = [];
  const events = [...String(html).matchAll(/"@type":\s*"SportsEvent"[\s\S]*?"name":\s*"([^"]+)"[\s\S]*?"competitor":\s*\[\s*\{[^}]*"name":\s*"([^"]+)"[\s\S]*?"name":\s*"([^"]+)"/g)];
  const text = stripTags(html);
  for (const event of events) {
    const home = decodeHtml(event[2]);
    const away = decodeHtml(event[3]);
    const idx = text.indexOf(`${home} ${away}`);
    const slice = idx >= 0 ? text.slice(idx, idx + 120) : '';
    const percents = [...slice.matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
    const one = percents.length >= 3 ? probs1x2(percents[0], percents[1], percents[2]) : null;
    const parsed = fixture(home, away, null, one ? { '1x2': one } : {});
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
