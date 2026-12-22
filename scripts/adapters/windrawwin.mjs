import { blockedAdapter } from './blocked.mjs';
import { stripTags } from '../lib/http.mjs';
import { fixture } from '../lib/picks.mjs';

export const meta = {
  id: 'windrawwin',
  name: 'WinDrawWin',
  category: 'statistical model',
  weight: 1.0,
  sisterGroup: 'predictz_windrawwin',
};
const adapter = blockedAdapter(meta, ['https://www.windrawwin.com/predictions/today/'], parseWinDrawWin);
export const pull = adapter.pull;

export function parseWinDrawWin(html) {
  const fixtures = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const text = stripTags(row);
    const teams = text.match(/([A-Za-z0-9 .'-]{3,40})\s+v\s+([A-Za-z0-9 .'-]{3,40})/i);
    const score = text.match(/\b(\d)\s*-\s*(\d)\b/);
    if (!teams || !score) continue;
    const home = Number(score[1]);
    const away = Number(score[2]);
    const parsed = fixture(teams[1], teams[2], null, {
      '1x2': { pick: home > away ? 'home' : home < away ? 'away' : 'draw', probability: 0.58, predictedScore: `${home}-${away}` },
      ou25: { pick: home + away > 2.5 ? 'over' : 'under', probability: 0.58 },
      btts: { pick: home > 0 && away > 0 ? 'yes' : 'no', probability: 0.58 },
    });
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
