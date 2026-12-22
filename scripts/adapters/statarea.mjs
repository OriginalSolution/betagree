import { decodeHtml, fetchText } from '../lib/http.mjs';
import { pct } from '../lib/odds.mjs';

export const sourceId = 'statarea';
export const meta = {
  id: 'statarea',
  name: 'Statarea',
  category: 'statistical model',
  weight: 1.1,
};
export const pull = pullStatarea;


export async function pullStatarea({ days = 3 } = {}) {
  const dates = upcomingIsoDates(days);
  const fixtures = [];
  const errors = [];
  for (const date of dates) {
    try {
      const html = await fetchText(`https://www.statarea.com/predictions/date/${date}`);
      fixtures.push(...parseStatarea(html, date));
      const extra = await fetchText(`https://www.statarea.com/predictions/date/${date}/starttime`).catch(() => '');
      if (extra) fixtures.push(...parseStatarea(extra, date));
    } catch (error) {
      errors.push(error.message);
    }
  }
  if (!fixtures.length) {
    const html = await fetchText('https://www.statarea.com/predictions');
    fixtures.push(...parseStatarea(html));
  }
  if (!fixtures.length) throw new Error(errors[0] || 'Statarea returned no fixtures');
  return { source: sourceId, fixtures: dedupe(fixtures) };
}

export function parseStatarea(html, fallbackDate) {
  const blocks = String(html).split(/<div class='match'/i).slice(1);
  const fixtures = [];
  for (const block of blocks) {
    const home = decodeHtml(block.match(/class='hostteam'[\s\S]*?class='name'>\s*<a[^>]*>([^<]+)/i)?.[1]);
    const away = decodeHtml(block.match(/class='guestteam'[\s\S]*?class='name'>\s*<a[^>]*>([^<]+)/i)?.[1]);
    if (!home || !away) continue;
    const stamp = block.match(/(\d{4}-\d{2}-\d{2} \d{2}:\d{2})/)?.[1];
    const time = block.match(/<div class='date'>(\d{2}:\d{2})<\/div>/)?.[1];
    const kickoff = stamp
      ? new Date(`${stamp.replace(' ', 'T')}:00Z`).toISOString()
      : fallbackDate && time
        ? new Date(`${fallbackDate}T${time}:00Z`).toISOString()
        : null;
    const values = [...block.matchAll(/<div class='coefbox[^']*'><div class='value[^']*'>(\d+)<\/div><\/div>/g)].map((m) => Number(m[1]));
    const [p1, px, p2, , , , , p25, , bts, ots] = values;
    const tip = decodeHtml(block.match(/class='type1'>([^<]+)/)?.[1] || '');
    const markets = {};
    if ([p1, px, p2].every(Number.isFinite)) {
      const probs = normalize3(p1, px, p2);
      markets['1x2'] = { pick: pick1x2(probs, tip), probability: Math.max(probs.home, probs.draw, probs.away), probs };
    }
    if (Number.isFinite(p25)) {
      const over = pct(p25);
      markets.ou25 = { pick: over >= 0.5 ? 'over' : 'under', probability: over >= 0.5 ? over : 1 - over, probs: { over, under: 1 - over } };
    }
    if (Number.isFinite(bts)) {
      const yes = pct(bts);
      markets.btts = { pick: yes >= 0.5 ? 'yes' : 'no', probability: yes >= 0.5 ? yes : 1 - yes, probs: { yes, no: Number.isFinite(ots) ? pct(ots) : 1 - yes } };
    }
    fixtures.push({ home, away, kickoff, league: null, markets, tip });
  }
  return fixtures;
}

function pick1x2(probs, tip) {
  if (tip === '1') return 'home';
  if (tip === 'X') return 'draw';
  if (tip === '2') return 'away';
  return Object.entries(probs).sort((a, b) => b[1] - a[1])[0][0];
}

function normalize3(a, b, c) {
  const home = pct(a), draw = pct(b), away = pct(c);
  const sum = home + draw + away;
  return { home: home / sum, draw: draw / sum, away: away / sum };
}

function upcomingIsoDates(days) {
  const out = [];
  const now = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i));
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function dedupe(fixtures) {
  const seen = new Set();
  return fixtures.filter((row) => {
    const key = `${row.home}|${row.away}|${row.kickoff}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
