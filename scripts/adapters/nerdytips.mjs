import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = { id: 'nerdytips', name: 'NerdyTips', category: 'statistical model', weight: 1.05 };

export async function pull() {
  const html = await fetchRemote('https://nerdytips.com/all-matches');
  const fixtures = parseNerdyTips(html);
  if (!fixtures.length) throw new Error('NerdyTips returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseNerdyTips(html) {
  const fixtures = [];
  for (const match of String(html).matchAll(/class="sr-only">([^<]+)<\/span>/g)) {
    const text = decodeHtml(match[1]);
    const teams = text.match(/^(.+?) vs (.+?),/);
    const tip = text.match(/Best tip:\s*([^,]+)/i)?.[1];
    const confidence = Number(text.match(/confidence\s*([\d.]+)/i)?.[1]);
    if (!teams || !tip) continue;
    const probability = Number.isFinite(confidence) ? Math.min(0.9, Math.max(0.52, confidence / 10)) : 0.58;
    const markets = marketFromPick(tip, probability);
    if (/away team wins or draw/i.test(tip)) markets['1x2'] = { pick: 'away', probability };
    if (/home team wins or draw/i.test(tip)) markets['1x2'] = { pick: 'home', probability };
    if (/away team wins/i.test(tip) && !/draw/.test(tip)) markets['1x2'] = { pick: 'away', probability };
    if (/home team wins/i.test(tip) && !/draw/.test(tip)) markets['1x2'] = { pick: 'home', probability };
    const parsed = fixture(teams[1], teams[2], null, markets);
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
