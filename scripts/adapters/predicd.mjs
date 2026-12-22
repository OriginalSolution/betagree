import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml, stripTags } from '../lib/http.mjs';
import { fixture, probs1x2 } from '../lib/picks.mjs';

export const meta = { id: 'predicd', name: 'Predicd', category: 'statistical model', weight: 1.1 };

export async function pull() {
  const html = await fetchRemote('https://www.predicd.com/en/football/');
  const fixtures = parsePredicd(html);
  if (!fixtures.length) throw new Error('Predicd returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parsePredicd(html) {
  const fixtures = [];
  const names = [...String(html).matchAll(/id="teamname"[^>]*>([^<]+)/g)].map((match) => decodeHtml(match[1]));
  const values = [...String(html).matchAll(/aria-valuenow="(\d+)"/g)].map((match) => Number(match[1]));
  const groups = [];
  for (let i = 0; i + 2 < values.length; i += 3) groups.push(values.slice(i, i + 3));
  for (let i = 0; i < groups.length; i++) {
    const home = names[i * 2];
    const away = names[i * 2 + 1];
    const one = probs1x2(groups[i][0], groups[i][1], groups[i][2]);
    const parsed = fixture(home, away, null, one ? { '1x2': one } : {});
    if (parsed) fixtures.push(parsed);
  }
  void stripTags;
  return fixtures;
}
