import { pageAdapter } from './page.mjs';
import { parseBlessing5g } from '../lib/wave6.mjs';

export const meta = {
  "id": "blessing5g_com",
  "name": "Blessing5G BTTS",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://blessing5g.com/btts-tips/"], parseBlessing5g, { timeoutMs: 15000, retries: 0 });
