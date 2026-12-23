import { pageAdapter } from './page.mjs';
import { parseSureSixPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "suresixpredict_com",
  "name": "SureSixPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://suresixpredict.com/"], parseSureSixPredict, { timeoutMs: 15000, retries: 0 });
