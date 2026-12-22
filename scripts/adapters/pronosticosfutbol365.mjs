import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml } from '../lib/http.mjs';
import { fixture, probs1x2 } from '../lib/picks.mjs';

export const meta = { id: 'pronosticosfutbol365', name: 'PronosticosFutbol365', category: 'statistical model', weight: 1.0 };

export async function pull() {
  const html = await fetchRemote('https://pronosticosfutbol365.com/predicciones-de-futbol/');
  const fixtures = parsePf365(html);
  if (!fixtures.length) throw new Error('PronosticosFutbol365 returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parsePf365(html) {
  const fixtures = [];
  for (const block of String(html).split(/class=['"]match['"]/i).slice(1)) {
    const home = decodeHtml(block.match(/class=['"]hostteam['"][\s\S]*?class=['"]name['"]>([^<]+)/)?.[1]);
    const away = decodeHtml(block.match(/class=['"]guestteam['"][\s\S]*?class=['"]name['"]>([^<]+)/)?.[1]);
    const values = [...block.matchAll(/class=['"]value[^'"]*['"]>(\d+)</g)].map((m) => Number(m[1]));
    const one = values.length >= 3 ? probs1x2(values[0], values[1], values[2]) : null;
    const markets = {};
    if (one) markets['1x2'] = one;
    if (values.length >= 8) {
      const over = values[7] / 100;
      markets.ou25 = { pick: over >= 0.5 ? 'over' : 'under', probability: Math.max(over, 1 - over), probs: { over, under: 1 - over } };
    }
    if (values.length >= 10) {
      const yes = values[9] / 100;
      markets.btts = { pick: yes >= 0.5 ? 'yes' : 'no', probability: Math.max(yes, 1 - yes), probs: { yes, no: 1 - yes } };
    }
    const parsed = fixture(home, away, null, markets);
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
