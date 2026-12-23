import { pageAdapter } from './page.mjs';
import { parseEuroFootballPicks } from '../lib/wave6.mjs';

export const meta = {
  "id": "eurofootballpicks_com",
  "name": "EuroFootballPicks",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://eurofootballpicks.com/data/predictions.json"], parseEuroFootballPicks, { timeoutMs: 15000, retries: 0 });
