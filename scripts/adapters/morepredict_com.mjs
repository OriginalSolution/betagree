import { pageAdapter } from './page.mjs';
import { parseMorePredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "morepredict_com",
  "name": "MorePredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://morepredict.com/"], parseMorePredict, { timeoutMs: 15000, retries: 0 });
