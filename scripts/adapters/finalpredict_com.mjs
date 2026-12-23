import { pageAdapter } from './page.mjs';
import { parseFinalPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "finalpredict_com",
  "name": "FinalPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://finalpredict.com/"], parseFinalPredict, { timeoutMs: 15000, retries: 0 });
