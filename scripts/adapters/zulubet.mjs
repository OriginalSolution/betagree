import { decodeHtml, fetchText } from '../lib/http.mjs';
import { pct } from '../lib/odds.mjs';

export const sourceId = 'zulubet';
export const meta = {
  id: 'zulubet',
  name: 'ZuluBet',
  category: 'statistical model',
  weight: 1.05,
};
export const pull = pullZuluBet;


export async function pullZuluBet({ days = 3 } = {}) {
  const urls = ['https://www.zulubet.com/'];
  for (const date of upcomingDates(days)) urls.push(`https://www.zulubet.com/tips-${date}.html`);
  const fixtures = [];
  const errors = [];
  for (const url of urls) {
    try {
      fixtures.push(...parseZuluBet(await fetchText(url)));
    } catch (error) {
      errors.push(`${url}: ${error.message}`);
    }
  }
  const unique = dedupe(fixtures);
  if (!unique.length) throw new Error(errors[0] || 'ZuluBet returned no fixtures');
  return { source: sourceId, fixtures: unique };
}

export function parseZuluBet(html) {
  const source = String(html);
  const starts = [...source.matchAll(/mf_usertime\('/g)].map((match) => match.index);
  const rows = starts.map((start, index) => source.slice(start, starts[index + 1] ?? start + 2500));
  const fixtures = [];
  for (const row of rows) {
    if (!/prob_table|prediction_full|\d+%/.test(row)) continue;
    const stamp = row.match(/mf_usertime\('([^']+)'\)/)?.[1] || row.match(/<noscript>([^<]+)<\/noscript>/)?.[1];
    const linked = row.match(/match-\d+\.html">([^<]+)<\/a>/);
    const plain = row.match(/flag-[a-z]+'[^>]*>\s*([^<]+?)\s*<\/td>/i);
    const teams = decodeHtml(linked?.[1] || plain?.[1] || '');
    const split = teams.split(/\s+-\s+/);
    if (split.length < 2) continue;
    const home = split[0].trim();
    const away = split.slice(1).join(' - ').trim();
    const p1 = Number(row.match(/>\s*1:\s*(\d+)%/)?.[1] || row.match(/prediction_full[^>]*>\s*(\d+)%/)?.[1]);
    const probs = extractPercents(row);
    if (!home || !away || !probs) continue;
    const league = decodeHtml(row.match(/title="([^"]+)"/)?.[1] || '');
    fixtures.push({
      home,
      away,
      kickoff: parseZuluKickoff(stamp),
      league,
      markets: {
        '1x2': {
          pick: Object.entries(probs).sort((a, b) => b[1] - a[1])[0][0],
          probability: Math.max(probs.home, probs.draw, probs.away),
          probs,
        },
      },
    });
    void p1;
  }
  return fixtures;
}

function extractPercents(row) {
  const home = Number(row.match(/1:\s*(\d+)%/)?.[1]);
  const draw = Number(row.match(/X:\s*(\d+)%/)?.[1]);
  const away = Number(row.match(/2:\s*(\d+)%/)?.[1]);
  if (![home, draw, away].every(Number.isFinite)) {
    const cells = [...row.matchAll(/prediction_full[^>]*>\s*(\d+)%/g)].map((m) => Number(m[1]));
    if (cells.length >= 3) return normalize(cells[0], cells[1], cells[2]);
    return null;
  }
  return normalize(home, draw, away);
}

function normalize(a, b, c) {
  const home = pct(a), draw = pct(b), away = pct(c);
  const sum = home + draw + away;
  return { home: home / sum, draw: draw / sum, away: away / sum };
}

function parseZuluKickoff(stamp) {
  if (!stamp) return null;
  const iso = stamp.match(/(\d{2})\/(\d{2})\/(\d{4}),\s*(\d{2}):(\d{2})/);
  if (iso) return new Date(`${iso[3]}-${iso[1]}-${iso[2]}T${iso[4]}:${iso[5]}:00Z`).toISOString();
  const alt = stamp.match(/(\d{2})-(\d{2}),\s*(\d{2}):(\d{2})/);
  if (alt) {
    const year = new Date().getUTCFullYear();
    return new Date(`${year}-${alt[2]}-${alt[1]}T${alt[3]}:${alt[4]}:00Z`).toISOString();
  }
  return null;
}

function upcomingDates(days) {
  const out = [];
  const now = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i));
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    out.push(`${dd}-${mm}-${d.getUTCFullYear()}`);
  }
  return out;
}

function dedupe(fixtures) {
  const seen = new Set();
  return fixtures.filter((row) => {
    const key = `${row.home}|${row.away}|${row.kickoff || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
