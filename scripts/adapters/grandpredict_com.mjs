import { pageAdapter } from './page.mjs';
import { parseGrandPredict } from '../lib/wave6.mjs';

export const meta = {
  "id": "grandpredict_com",
  "name": "GrandPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://grandpredict.com/"], parseGrandPredict, { timeoutMs: 15000, retries: 0 });
