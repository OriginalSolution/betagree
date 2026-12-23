import { decodeHtml, fetchText } from '../lib/http.mjs';
import { pct } from '../lib/odds.mjs';

export const sourceId = 'olbg';
export const meta = {
  id: 'olbg',
  name: 'OLBG',
  category: 'community',
  weight: 0.9,
};
export const pull = pullOlbg;


export async function pullOlbg() {
  const pages = await Promise.all(
    [1, 2, 3].map((page) =>
      fetchText(`https://www.olbg.com/betting-tips/Football/${page}`, { timeoutMs: 22000, retries: 0 }).catch(() => ''),
    ),
  );
  const fixtures = dedupe(pages.flatMap((html) => parseOlbg(html)));
  if (!fixtures.length) throw new Error('OLBG returned no fixtures');
  return { source: sourceId, fixtures };
}

export function parseOlbg(html) {
  const items = String(html).split(/<li class="/i).slice(1);
  const byKey = new Map();
  for (const item of items) {
    const event = decodeHtml(item.match(/itemprop="name">([^<]+)</)?.[1] || '');
    const teams = event.split(/\s+v\s+/i);
    if (teams.length < 2) continue;
    const home = teams[0].trim();
    const away = teams.slice(1).join(' v ').trim();
    const kickoff = item.match(/datetime="([^"]+)"/)?.[1] || null;
    const league = decodeHtml(item.match(/<p class="text-sm truncate">[\s\S]*?<\/i>\s*([^<]+)<\/p>/)?.[1] || '');
    const marketName = decodeHtml(item.match(/<p class="truncate text-sm">([^<]+)<\/p>/)?.[1] || '');
    const selection = decodeHtml(item.match(/<h4[^>]*>([^<]+)<\/h4>/)?.[1] || '');
    const confidence = Number(item.match(/--confidence:\s*(\d+)%/)?.[1] || item.match(/>(\d+)%<\/span>/)?.[1]);
    const key = `${home}|${away}|${kickoff || ''}`;
    const row = byKey.get(key) || { home, away, kickoff: kickoff ? new Date(kickoff).toISOString() : null, league, markets: {} };
    applyOlbgMarket(row, marketName, selection, confidence);
    byKey.set(key, row);
  }
  return [...byKey.values()].filter((row) => Object.keys(row.markets).length);
}

function dedupe(fixtures) {
  const byKey = new Map();
  for (const row of fixtures) {
    const key = `${row.home}|${row.away}|${row.kickoff || ''}`;
    const current = byKey.get(key);
    if (!current) byKey.set(key, row);
    else current.markets = { ...current.markets, ...row.markets };
  }
  return [...byKey.values()];
}

function applyOlbgMarket(row, marketName, selection, confidence) {
  const p = Number.isFinite(confidence) ? pct(confidence) : 0.57;
  if (/full time result/i.test(marketName)) {
    const pick = mapTeamPick(row, selection);
    if (!pick) return;
    row.markets['1x2'] = {
      pick,
      probability: p,
      probs: distribute3(pick, p),
    };
  }
  if (/total goals/i.test(marketName)) {
    if (/over 1\.5/i.test(selection)) row.markets.ou15 = { pick: 'over', probability: p, probs: { over: p, under: 1 - p } };
    if (/under 1\.5/i.test(selection)) row.markets.ou15 = { pick: 'under', probability: p, probs: { over: 1 - p, under: p } };
    if (/over 2\.5/i.test(selection)) row.markets.ou25 = { pick: 'over', probability: p, probs: { over: p, under: 1 - p } };
    if (/under 2\.5/i.test(selection)) row.markets.ou25 = { pick: 'under', probability: p, probs: { over: 1 - p, under: p } };
    if (/over 3\.5/i.test(selection)) row.markets.ou35 = { pick: 'over', probability: p, probs: { over: p, under: 1 - p } };
    if (/under 3\.5/i.test(selection)) row.markets.ou35 = { pick: 'under', probability: p, probs: { over: 1 - p, under: p } };
  }
  if (/draw no bet/i.test(marketName)) {
    const pick = mapTeamPick(row, selection);
    if (pick === 'home' || pick === 'away') {
      row.markets.dnb = { pick, probability: p, probs: pick === 'home' ? { home: p, away: 1 - p } : { home: 1 - p, away: p } };
    }
  }
  if (/both teams/i.test(marketName)) {
    if (/yes/i.test(selection)) row.markets.btts = { pick: 'yes', probability: p, probs: { yes: p, no: 1 - p } };
    if (/no/i.test(selection)) row.markets.btts = { pick: 'no', probability: p, probs: { yes: 1 - p, no: p } };
  }
}

function mapTeamPick(row, selection) {
  const value = selection.toLowerCase();
  if (value === 'draw' || value === 'x') return 'draw';
  if (similar(value, row.home)) return 'home';
  if (similar(value, row.away)) return 'away';
  return null;
}

function similar(a, b) {
  const left = a.replace(/[^a-z0-9]+/g, '');
  const right = String(b).toLowerCase().replace(/[^a-z0-9]+/g, '');
  return left === right || left.includes(right) || right.includes(left);
}

function distribute3(pick, p) {
  const rest = (1 - p) / 2;
  return {
    home: pick === 'home' ? p : rest,
    draw: pick === 'draw' ? p : rest,
    away: pick === 'away' ? p : rest,
  };
}
