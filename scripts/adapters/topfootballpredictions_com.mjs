import { pageAdapter } from './page.mjs';
import { parseTopFootballPredictions } from '../lib/wave5.mjs';

export const meta = {
  "id": "topfootballpredictions_com",
  "name": "Top Football Predictions",
  "category": "statistical model",
  "weight": 1.0
};
export const pull = pageAdapter(meta, ["https://topfootballpredictions.com/"], parseTopFootballPredictions, { timeoutMs: 15000, retries: 0 });
