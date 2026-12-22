import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml, stripTags } from '../lib/http.mjs';
import { fixture, probs1x2 } from '../lib/picks.mjs';

export const meta = { id: 'betimate', name: 'Betimate', category: 'statistical model', weight: 1.1 };

export async function pull() {
  const html = await fetchRemote('https://betimate.com/');
  const fixtures = parseBetimate(html);
  if (!fixtures.length) throw new Error('Betimate returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseBetimate(html) {
  const fixtures = [];
  const blocks = String(html).split(/itemprop="name" content="/i).slice(1);
  const text = stripTags(html);
  for (const block of blocks) {
    const name = decodeHtml(block.match(/^([^"]+)/)?.[1] || '');
    const teams = name.split(/\s+vs\s+/i);
    const kickoff = block.match(/itemprop="startDate" content="([^"]+)"/)?.[1];
    if (teams.length < 2) continue;
    const idx = text.indexOf(`${teams[0]} ${teams[1]}`);
    const slice = idx >= 0 ? text.slice(idx, idx + 90) : '';
    const nums = [...slice.matchAll(/\b(\d{1,2})\b/g)].map((m) => Number(m[1]));
    const triple = nums.length >= 6 ? nums.slice(3, 6) : nums.slice(0, 3);
    const one = triple.length === 3 && triple.every((n) => n <= 100) ? probs1x2(triple[0], triple[1], triple[2]) : null;
    const score = slice.match(/\b(\d)\s*-\s*(\d)\b/);
    const markets = {};
    if (one) markets['1x2'] = { ...one, predictedScore: score ? `${score[1]}-${score[2]}` : null };
    const parsed = fixture(teams[0], teams[1], kickoff ? new Date(kickoff).toISOString() : null, markets);
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
