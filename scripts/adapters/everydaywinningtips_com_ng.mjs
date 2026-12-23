import { pageAdapter } from './page.mjs';
import { parseEverydayWinningTips } from '../lib/wave5.mjs';

export const meta = {
  "id": "everydaywinningtips_com_ng",
  "name": "Everyday Winning Tips",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://everydaywinningtips.com.ng/"], parseEverydayWinningTips, { timeoutMs: 15000, retries: 0 });
