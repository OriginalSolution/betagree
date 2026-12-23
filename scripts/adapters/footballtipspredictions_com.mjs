import { pageAdapter } from './page.mjs';
import { parseTipsRow } from '../lib/wave5.mjs';

export const meta = {
  "id": "footballtipspredictions_com",
  "name": "Football Tips Predictions",
  "category": "editorial",
  "weight": 0.95,
  "sisterGroup": "tipsrow_soccerpredictions"
};
export const pull = pageAdapter(meta, ["https://footballtipspredictions.com/"], parseTipsRow, { timeoutMs: 15000, retries: 0 });
