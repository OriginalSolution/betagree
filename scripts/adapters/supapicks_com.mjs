import { pageAdapter } from './page.mjs';
import { parseSupaPicks } from '../lib/wave6.mjs';

export const meta = {
  "id": "supapicks_com",
  "name": "SupaPicks",
  "category": "editorial",
  "weight": 0.95,
  "sisterGroup": "punterscore_supapicks"
};
export const pull = pageAdapter(meta, ["https://www.supapicks.com/"], parseSupaPicks, { timeoutMs: 15000, retries: 0 });
