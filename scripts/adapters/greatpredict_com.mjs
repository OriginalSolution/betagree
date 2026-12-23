import { pageAdapter } from './page.mjs';
import { parseGreatPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "greatpredict_com",
  "name": "GreatPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://greatpredict.com/"], parseGreatPredict, { timeoutMs: 15000, retries: 0 });
