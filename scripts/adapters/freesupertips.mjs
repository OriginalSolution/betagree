import { pageAdapter } from './page.mjs';
import { parseFreeSuperTipsList, parseFreeSuperTipsDetail } from '../lib/wave3.mjs';

export const meta = {
  timeoutMs: 50000,
  "id": "freesupertips",
  "name": "FreeSuperTips",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://www.freesupertips.com/predictions/"], () => [], { details: { extractLinks: parseFreeSuperTipsList, parseDetail: parseFreeSuperTipsDetail, limit: 16 } });
