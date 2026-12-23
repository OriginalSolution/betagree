import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';
import { marketsFromTip } from '../lib/htmlparse.mjs';

export const meta = { id: 'betsloaded', name: 'Betsloaded', category: 'editorial', weight: 0.9 };

export async function pull() {
  const html = await fetchRemote('https://www.betsloaded.com/', { timeoutMs: 12000, retries: 1 });
  const fixtures = parseBetsloaded(html);
  if (!fixtures.length) throw new Error('Betsloaded returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseBetsloaded(html) {
  const fixtures = [];
  for (const row of String(html).split(/class="bl-match-row"/i).slice(1)) {
    const names = [...row.matchAll(/class="bl-match-row__name"[^>]*>([^<]+)/g)].map((m) => decodeHtml(m[1]));
    const tip = decodeHtml(row.match(/bl-match-row__pred-value[\s\S]*?<span>([^<]+)/)?.[1] || '');
    const time = decodeHtml(row.match(/bl-match-row__time-text">([^<]+)/)?.[1] || '');
    if (names.length < 2 || !tip) continue;
    const markets = marketsFromTip(tip, names[0], names[1]);
    const parsed = fixture(names[0], names[1], null, Object.keys(markets).length ? markets : marketFromPick(tip));
    if (parsed) fixtures.push({ ...parsed, kickoff: time || null });
  }
  return fixtures;
}
