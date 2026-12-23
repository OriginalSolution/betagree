import { pageAdapter } from './page.mjs';
import { parseMixedOdds } from '../lib/wave5.mjs';

export const meta = {
  "id": "mixedodds_com",
  "name": "MixedOdds",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://mixedodds.com/"], parseMixedOdds, { timeoutMs: 15000, retries: 0 });
