import { pageAdapter } from './page.mjs';
import { parseWinningTipsOrg } from '../lib/wave5.mjs';

export const meta = {
  "id": "winningtips_org",
  "name": "Winning Tips",
  "category": "editorial",
  "weight": 0.85
};
export const pull = pageAdapter(meta, ["https://winningtips.org/"], parseWinningTipsOrg, { timeoutMs: 15000, retries: 0 });
