import { pageAdapter } from './page.mjs';
import { parseAllJackpot } from '../lib/wave6.mjs';

export const meta = {
  "id": "alljackpotpredictions_com",
  "name": "AllJackpotPredictions",
  "category": "editorial",
  "weight": 0.95,
  "sisterGroup": "bao_alljackpot"
};
export const pull = pageAdapter(meta, ["https://alljackpotpredictions.com/predictions-today"], parseAllJackpot, { timeoutMs: 15000, retries: 0 });
