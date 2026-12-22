import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml } from '../lib/http.mjs';
import { fixture, marketFromPick, probs1x2 } from '../lib/picks.mjs';

export const meta = { id: 'soccerpredictions', name: 'SoccerPredictions.net', category: 'statistical model', weight: 1.05 };

export async function pull() {
  const html = await fetchRemote('https://soccerpredictions.net/today-football-predictions');
  const fixtures = parseSoccerPredictions(html);
  if (!fixtures.length) throw new Error('SoccerPredictions.net returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseSoccerPredictions(html) {
  const fixtures = [];
  for (const row of String(html).split(/<li data-odds=/i).slice(1)) {
    const teams = [...row.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => decodeHtml(m[1]));
    const percents = [...row.matchAll(/<b>(\d+)%<\/b>/g)].map((m) => Number(m[1]));
    const tip = decodeHtml(row.match(/class="tip">([^<]+)/)?.[1] || '');
    if (teams.length < 2) continue;
    const markets = {};
    const one = percents.length >= 3 ? probs1x2(percents[0], percents[1], percents[2]) : null;
    if (one) markets['1x2'] = one;
    Object.assign(markets, marketFromPick(tip));
    const parsed = fixture(teams[0], teams[1], null, markets);
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
