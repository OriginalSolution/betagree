import { fetchRemote } from '../lib/remote.mjs';
import { decodeHtml, stripTags } from '../lib/http.mjs';
import { fixture } from '../lib/picks.mjs';

export const meta = { id: 'footballpredictionsnet', name: 'FootballPredictions.net', category: 'editorial', weight: 0.9 };

export async function pull() {
  const pages = await Promise.all(
    [
      'https://footballpredictions.net/win-draw-win-predictions-full-time-result-betting-tips',
      'https://footballpredictions.net/both-teams-to-score-predictions-btts-betting-tips',
      'https://footballpredictions.net/over-under-2-5-goals-predictions-betting-tips',
    ].map((url) => fetchRemote(url).catch(() => '')),
  );
  const fixtures = pages.flatMap((html, index) => parseFpNet(html, index));
  if (!fixtures.length) throw new Error('FootballPredictions.net returned no fixtures');
  return { source: meta.id, fixtures };
}

export function parseFpNet(html, page = 0) {
  const fixtures = [];
  const text = stripTags(html);
  const re = /([A-Za-z0-9 .'-]{3,40})\s+([A-Za-z0-9 .'-]{3,40})\s+\d{4}-\d{2}-\d{2}[^👉]{0,40}👉\s*([^👉]{3,60})/g;
  let match;
  while ((match = re.exec(text))) {
    const tip = decodeHtml(match[3]);
    const markets = {};
    if (page === 0) {
      if (/draw/i.test(tip)) markets['1x2'] = { pick: 'draw', probability: 0.58 };
      else if (tip.toLowerCase().includes(match[2].toLowerCase().slice(0, 6))) markets['1x2'] = { pick: 'away', probability: 0.58 };
      else markets['1x2'] = { pick: 'home', probability: 0.58 };
    } else if (page === 1) {
      markets.btts = { pick: /no/i.test(tip) ? 'no' : 'yes', probability: 0.58 };
    } else {
      markets.ou25 = { pick: /under/i.test(tip) ? 'under' : 'over', probability: 0.58 };
    }
    const home = match[1].replace(/^.*\d\s+/, '').trim();
    const parsed = fixture(home, match[2], null, markets);
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
