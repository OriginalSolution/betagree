import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = { id: 'tips180', name: 'Tips180', category: 'editorial', weight: 0.9 };

export async function pull() {
  const html = await fetchRemote('https://www.tips180.com/');
  const fixtures = parseTips180(html);
  if (!fixtures.length) throw new Error('Tips180 returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseTips180(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const name = decodeHtml(row.match(/text-foreground">([^<]+)</)?.[1] || '');
    const teams = name.split(/\s+vs\s+/i);
    const tip = decodeHtml(row.match(/text-primary">([^<]+)</)?.[1] || '');
    if (teams.length < 2) continue;
    const parsed = fixture(teams[0], teams[1], null, marketFromPick(tip));
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
