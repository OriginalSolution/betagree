import { pageAdapter } from './page.mjs';
import { parseBaoPredictions } from '../lib/wave6.mjs';

export const meta = {
  "id": "baopredictions_com",
  "name": "Bao Predictions",
  "category": "editorial",
  "weight": 0.95,
  "sisterGroup": "bao_alljackpot"
};
export const pull = pageAdapter(meta, ["https://baopredictions.com/"], parseBaoPredictions, { timeoutMs: 15000, retries: 0 });
