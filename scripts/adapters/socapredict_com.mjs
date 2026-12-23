import { pageAdapter } from './page.mjs';
import { parseSocaPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "socapredict_com",
  "name": "SocaPredict",
  "category": "editorial",
  "weight": 0.85
};
export const pull = pageAdapter(meta, ["https://socapredict.com/"], parseSocaPredict, { timeoutMs: 15000, retries: 0 });
