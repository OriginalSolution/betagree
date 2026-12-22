import { pageAdapter } from './page.mjs';
import { parseMightyTipsList, parseMightyTipsDetail } from '../lib/wave3.mjs';

export const meta = {
  timeoutMs: 50000,
  "id": "mightytips",
  "name": "MightyTips",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://www.mightytips.com/football-predictions/"], () => [], { details: { extractLinks: parseMightyTipsList, parseDetail: parseMightyTipsDetail, limit: 12 } });
