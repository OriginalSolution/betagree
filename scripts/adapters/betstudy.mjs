import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml } from '../lib/http.mjs';
import { dedupeFixtures, fixture, probs1x2 } from '../lib/picks.mjs';

export const meta = { id: 'betstudy', name: 'BetStudy', category: 'statistical model', weight: 1.1 };

export async function pull() {
  const pages = await Promise.all(
    [
      'https://www.betstudy.com/predictions/',
      'https://www.betstudy.com/predictions/over-under-25/',
      'https://www.betstudy.com/predictions/both-teams-to-score/',
    ].map((url) => fetchRemote(url).catch(() => '')),
  );
  const fixtures = dedupeFixtures(pages.flatMap((html, index) => parseBetStudy(html, index)));
  if (!fixtures.length) throw new Error('BetStudy returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseBetStudy(html, page = 0) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const teams = decodeHtml(row.match(/class="match-info"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/)?.[1] || '').split(/\s{2,}|\n/).map((s) => s.trim()).filter(Boolean);
    const names = decodeHtml(row.match(/<a title="[^"]+" href="\/prediction\/[^"]+">([\s\S]*?)<\/a>/)?.[1] || '')
      .split(/\n|<br\s*\/?>/i)
      .map((part) => decodeHtml(part))
      .filter(Boolean);
    const pair = names.length >= 2 ? names : teams;
    if (pair.length < 2) continue;
    const percents = [...row.matchAll(/<td>(\d+)%<\/td>/g)].map((m) => Number(m[1]));
    const markets = {};
    if (page === 0 && percents.length >= 3) {
      const one = probs1x2(percents[0], percents[1], percents[2]);
      if (one) markets['1x2'] = one;
    } else if (page === 1 && percents.length >= 2) {
      const over = percents[0] / 100;
      markets.ou25 = { pick: over >= 0.5 ? 'over' : 'under', probability: Math.max(over, 1 - over), probs: { over, under: 1 - over } };
    } else if (page === 2 && percents.length >= 2) {
      const yes = percents[0] / 100;
      markets.btts = { pick: yes >= 0.5 ? 'yes' : 'no', probability: Math.max(yes, 1 - yes), probs: { yes, no: 1 - yes } };
    }
    const parsed = fixture(pair[0], pair[1], null, markets);
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
