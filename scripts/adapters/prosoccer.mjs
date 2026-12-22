import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml } from '../lib/http.mjs';
import { fixture, probs1x2 } from '../lib/picks.mjs';

export const meta = { id: 'prosoccer', name: 'ProSoccer', category: 'statistical model', weight: 1.1 };

export async function pull() {
  const html = await fetchRemote('https://www.prosoccer.gr/en/football/predictions/');
  const fixtures = parseProSoccer(html);
  if (!fixtures.length) throw new Error('ProSoccer returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseProSoccer(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const teams = decodeHtml(row.match(/class="mio[^"]*"[^>]*>([\s\S]*?)<\/td>/)?.[1] || '').split(/\s+-\s+/);
    if (teams.length < 2) continue;
    const probs = [...row.matchAll(/class="pu\d[^"]*">(\d+)/g)].map((m) => Number(m[1]));
    const one = probs.length >= 3 ? probs1x2(probs[0], probs[1], probs[2]) : null;
    const score = decodeHtml(row.match(/<td>(\d-\d)<\/td>/)?.[1] || '');
    const ou = [...row.matchAll(/<td class="">(\d+)<\/td>/g)].map((m) => Number(m[1]));
    const markets = {};
    if (one) markets['1x2'] = { ...one, predictedScore: score || null };
    if (ou.length >= 2) {
      const under = ou[0] / 100;
      const over = ou[1] / 100;
      markets.ou25 = { pick: over >= under ? 'over' : 'under', probability: Math.max(over, under), probs: { over, under }, predictedScore: score || null };
    }
    const parsed = fixture(teams[0], teams[1], null, markets, { predictedScore: score || null });
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
