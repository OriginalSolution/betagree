import { pageAdapter } from './page.mjs';
import { parseStats24 } from '../lib/wave5.mjs';

export const meta = {
  "id": "stats24_com",
  "name": "Stats24 Football Predictions",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://stats24.com/football/predictions"], parseStats24, { timeoutMs: 15000, retries: 0 });
