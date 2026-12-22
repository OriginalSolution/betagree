import { pageAdapter } from './page.mjs';
import { parseR2Bet } from '../lib/wave3.mjs';

export const meta = {
  "id": "r2bet",
  "name": "R2Bet",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://r2bet.com/"], parseR2Bet, {});
