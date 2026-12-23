import { pageAdapter } from './page.mjs';
import { parseBetWinningTips } from '../lib/wave5.mjs';

export const meta = {
  "id": "betwinningtips_com",
  "name": "Bet Winning Tips",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://betwinningtips.com/"], parseBetWinningTips, { timeoutMs: 15000, retries: 0 });
