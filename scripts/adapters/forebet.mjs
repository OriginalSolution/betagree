import { blockedAdapter } from './blocked.mjs';
import { decodeHtml } from '../lib/http.mjs';
import { fixture, probs1x2 } from '../lib/picks.mjs';

export const meta = { id: 'forebet', name: 'Forebet', category: 'statistical model', weight: 1.15 };
const adapter = blockedAdapter(
  meta,
  [
    'https://www.forebet.com/en/football-tips-and-predictions-for-today',
    'https://www.forebet.com/en/football-predictions/under-over-25-goals',
    'https://www.forebet.com/en/football-predictions/both-to-score',
  ],
  parseForebet,
);
export const pull = adapter.pull;
export { meta as default };

export function parseForebet(html) {
  const rows = String(html).split(/class="rcnt/i).slice(1);
  const fixtures = [];
  for (const row of rows) {
    const home = decodeHtml(row.match(/class="homeTeam"[^>]*>[\s\S]*?<span[^>]*>([^<]+)/i)?.[1] || row.match(/itemprop="homeTeam"[\s\S]*?itemprop="name"[^>]*>([^<]+)/)?.[1]);
    const away = decodeHtml(row.match(/class="awayTeam"[^>]*>[\s\S]*?<span[^>]*>([^<]+)/i)?.[1] || row.match(/itemprop="awayTeam"[\s\S]*?itemprop="name"[^>]*>([^<]+)/)?.[1]);
    const percents = [...row.matchAll(/class="fprc"[^>]*>\s*<span[^>]*>(\d+)/g)].map((m) => Number(m[1]));
    const one = percents.length >= 3 ? probs1x2(percents[0], percents[1], percents[2]) : null;
    const kickoff = row.match(/datetime="([^"]+)"/)?.[1] || null;
    const markets = {};
    if (one) markets['1x2'] = one;
    const parsed = fixture(home, away, kickoff ? new Date(kickoff).toISOString() : null, markets);
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
