import { pageAdapter } from './page.mjs';
import { parseMustWinPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "mustwinpredict_com",
  "name": "MustWinPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://mustwinpredict.com/"], parseMustWinPredict, { timeoutMs: 15000, retries: 0 });
