import { pageAdapter } from './page.mjs';
import { parseFootballTipsKe } from '../lib/wave6.mjs';

export const meta = {
  "id": "footballtips_ke",
  "name": "Football Tips Kenya",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://www.footballtips.ke/"], parseFootballTipsKe, { timeoutMs: 15000, retries: 0 });
