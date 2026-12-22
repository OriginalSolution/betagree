import { blockedAdapter } from './blocked.mjs';
import { decodeHtml, stripTags } from '../lib/http.mjs';
import { fixture, marketFromPick } from '../lib/picks.mjs';

export const meta = {
  id: 'predictz',
  name: 'PredictZ',
  category: 'statistical model',
  weight: 1.0,
  sisterGroup: 'predictz_windrawwin',
};
const adapter = blockedAdapter(meta, ['https://www.predictz.com/predictions/'], parsePredictz);
export const pull = adapter.pull;

export function parsePredictz(html) {
  const fixtures = [];
  const rows = String(html).split(/<tr[\s>]/i).slice(1);
  for (const row of rows) {
    const text = stripTags(row);
    const teams = text.match(/([A-Za-z0-9 .'-]{3,40})\s+v\s+([A-Za-z0-9 .'-]{3,40})/i);
    const score = text.match(/\b(\d)\s*-\s*(\d)\b/);
    if (!teams) continue;
    const markets = {};
    if (score) {
      const home = Number(score[1]);
      const away = Number(score[2]);
      markets['1x2'] = { pick: home > away ? 'home' : home < away ? 'away' : 'draw', probability: 0.58, predictedScore: `${home}-${away}` };
      markets.ou25 = { pick: home + away > 2.5 ? 'over' : 'under', probability: 0.58 };
      markets.btts = { pick: home > 0 && away > 0 ? 'yes' : 'no', probability: 0.58 };
    } else {
      Object.assign(markets, marketFromPick(decodeHtml(row.match(/class="[^"]*pred[^"]*"[^>]*>([^<]+)/)?.[1])));
    }
    const parsed = fixture(teams[1], teams[2], null, markets);
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
