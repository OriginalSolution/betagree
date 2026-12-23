import { pageAdapter } from './page.mjs';
import { parseTipsterPlus } from '../lib/wave6.mjs';

export const meta = {
  "id": "tipsterplus_com",
  "name": "TipsterPlus",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://tipsterplus.com/"], parseTipsterPlus, { timeoutMs: 15000, retries: 0 });
