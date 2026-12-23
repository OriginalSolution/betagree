import { pageAdapter } from './page.mjs';
import { parseCorrectPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "correctpredict_com",
  "name": "CorrectPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://correctpredict.com/"], parseCorrectPredict, { timeoutMs: 15000, retries: 0 });
