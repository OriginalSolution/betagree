import { pageAdapter } from './page.mjs';
import { parseTrustPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "trustpredict_com",
  "name": "TrustPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://trustpredict.com/"], parseTrustPredict, { timeoutMs: 15000, retries: 0 });
