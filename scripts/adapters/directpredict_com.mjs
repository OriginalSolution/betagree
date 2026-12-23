import { pageAdapter } from './page.mjs';
import { parseDirectPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "directpredict_com",
  "name": "DirectPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://directpredict.com/"], parseDirectPredict, { timeoutMs: 15000, retries: 0 });
