import { pageAdapter } from './page.mjs';
import { parseFreeFootballPredictionsNet } from '../lib/wave5.mjs';

export const meta = {
  "id": "freefootballpredictions_net",
  "name": "FreeFootballPredictions.net",
  "category": "editorial",
  "weight": 0.85
};
export const pull = pageAdapter(meta, ["https://freefootballpredictions.net/"], parseFreeFootballPredictionsNet, { timeoutMs: 15000, retries: 0 });
