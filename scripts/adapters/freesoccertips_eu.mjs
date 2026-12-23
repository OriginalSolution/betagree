import { pageAdapter } from './page.mjs';
import { parseFreeSoccerTipsEu } from '../lib/wave5.mjs';

export const meta = {
  "id": "freesoccertips_eu",
  "name": "FreeSoccerTips.eu",
  "category": "editorial",
  "weight": 0.85
};
export const pull = pageAdapter(meta, ["https://freesoccertips.eu/"], parseFreeSoccerTipsEu, { timeoutMs: 15000, retries: 0 });
