import { blockedAdapter } from './blocked.mjs';
import { stripTags } from '../lib/http.mjs';
import { fixture, probs1x2 } from '../lib/picks.mjs';

export const meta = { id: 'oddspedia', name: 'Oddspedia', category: 'statistical model', weight: 1.05 };
const adapter = blockedAdapter(meta, ['https://oddspedia.com/football/tips'], parseOddspedia);
export const pull = adapter.pull;

export function parseOddspedia(html) {
  const fixtures = [];
  const chunks = String(html).split(/football\//i).slice(1);
  for (const chunk of chunks) {
    const text = stripTags(chunk.slice(0, 1200));
    const teams = text.match(/([A-Za-z0-9 .'-]{3,40})\s+(?:vs?\.?|-)\s+([A-Za-z0-9 .'-]{3,40})/);
    const percents = [...text.matchAll(/(\d{1,2})%/g)].map((m) => Number(m[1]));
    if (!teams || percents.length < 3) continue;
    const one = probs1x2(percents[0], percents[1], percents[2]);
    const parsed = fixture(teams[1], teams[2], null, one ? { '1x2': one } : {});
    if (parsed) fixtures.push(parsed);
  }
  return fixtures;
}
