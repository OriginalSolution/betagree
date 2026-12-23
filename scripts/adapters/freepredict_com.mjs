import { pageAdapter } from './page.mjs';
import { parseFreePredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "freepredict_com",
  "name": "FreePredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://freepredict.com/"], parseFreePredict, { timeoutMs: 15000, retries: 0 });
