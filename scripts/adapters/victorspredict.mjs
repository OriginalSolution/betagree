import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml, stripTags } from '../lib/http.mjs';
import { fixture, marketFromPick, probs1x2 } from '../lib/picks.mjs';

export const meta = { id: 'victorspredict', name: 'VictorsPredict', category: 'statistical model', weight: 1.05 };

export async function pull() {
  const html = await fetchRemote('https://www.victorspredict.com/');
  const fixtures = parseVictors(html);
  if (!fixtures.length) throw new Error('VictorsPredict returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseVictors(html) {
  const fixtures = [];
  const text = stripTags(html);
  const re = /([A-Za-z0-9 .'-]{3,40})\s+VS\s+([A-Za-z0-9 .'-]{3,40})[\s\S]{0,220}?(\d+)%\s+([\d.]+)?[\s\S]{0,80}?(Home Win|Away Win|Draw|BTTS|Over 2\.5|Under 2\.5)[\s\S]{0,80}?(\d+)%\s+([A-Za-z0-9 .'-]+)\s+(\d+)%\s+Draw\s+(\d+)%/gi;
  let match;
  while ((match = re.exec(text))) {
    const markets = marketFromPick(match[5], Number(match[3]) / 100);
    const one = probs1x2(match[6], match[8], match[9]);
    if (one) markets['1x2'] = one;
    const home = decodeHtml(match[1]).replace(/^.*(?:Liga|League|Cup)\s+\d*\s*/i, '').trim();
    const parsed = fixture(home, decodeHtml(match[2]), null, markets);
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
