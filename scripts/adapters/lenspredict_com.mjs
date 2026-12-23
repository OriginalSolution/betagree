import { pageAdapter } from './page.mjs';
import { parseLensPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "lenspredict_com",
  "name": "LensPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://lenspredict.com/"], parseLensPredict, { timeoutMs: 15000, retries: 0 });
