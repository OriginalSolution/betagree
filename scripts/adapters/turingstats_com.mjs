import { pageAdapter } from './page.mjs';
import { parseTuringStats } from '../lib/wave6.mjs';

export const meta = {
  "id": "turingstats_com",
  "name": "TuringStats",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://turingstats.com/football-predictions/this-week"], parseTuringStats, { timeoutMs: 15000, retries: 0 });
