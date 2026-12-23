import { pageAdapter } from './page.mjs';
import { parseSurestPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "surestpredict_com",
  "name": "SurestPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://surestpredict.com/"], parseSurestPredict, { timeoutMs: 15000, retries: 0 });
