import { pageAdapter } from './page.mjs';
import { parseKcPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "kcpredict_com",
  "name": "KC Predict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://kcpredict.com/"], parseKcPredict, { timeoutMs: 15000, retries: 0 });
