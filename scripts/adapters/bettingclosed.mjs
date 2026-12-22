import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml, stripTags } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = { id: 'bettingclosed', name: 'BettingClosed', category: 'statistical model', weight: 0.95 };

export async function pull() {
  const html = await fetchRemote('https://www.bettingclosed.com/predictions/date-matches/today');
  const fixtures = parseBettingClosed(html);
  if (!fixtures.length) throw new Error('BettingClosed returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseBettingClosed(html) {
  const fixtures = [];
  const events = [...String(html).matchAll(/"homeTeam":\{"@type":"SportsTeam","name":"([^"]+)"[\s\S]*?"awayTeam":\{"@type":"SportsTeam","name":"([^"]+)"[\s\S]*?"startDate":"([^"]+)"/g)];
  const text = stripTags(html);
  for (const event of events) {
    const home = decodeHtml(event[1]);
    const away = decodeHtml(event[2]);
    const idx = text.indexOf(home);
    const slice = idx >= 0 ? text.slice(idx, idx + 80) : '';
    const tip = slice.match(/\b(1X|X2|12|1|X|2)\b/)?.[1];
    const parsed = fixture(home, away, new Date(event[3]).toISOString(), marketFromPick(tip));
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
