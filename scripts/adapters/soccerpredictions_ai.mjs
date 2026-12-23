import { pageAdapter } from './page.mjs';
import { parseTipsRow } from '../lib/wave5.mjs';

export const meta = {
  "id": "soccerpredictions_ai",
  "name": "SoccerPredictions.ai",
  "category": "editorial",
  "weight": 0.95,
  "sisterGroup": "tipsrow_soccerpredictions"
};
export const pull = pageAdapter(meta, ["https://soccerpredictions.ai/"], parseTipsRow, { timeoutMs: 15000, retries: 0 });
