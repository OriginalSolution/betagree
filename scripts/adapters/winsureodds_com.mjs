import { pageAdapter } from './page.mjs';
import { parseWinSureOdds } from '../lib/wave5.mjs';

export const meta = {
  "id": "winsureodds_com",
  "name": "WinSureOdds Over 1.5",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://winsureodds.com/over-1-5-goals-predictions"], parseWinSureOdds, { timeoutMs: 15000, retries: 0 });
