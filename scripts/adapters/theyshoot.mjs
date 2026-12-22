import { pageAdapter } from './page.mjs';
import { parseTheyShoot } from '../lib/wave3.mjs';

export const meta = {
  "id": "theyshoot",
  "name": "TheyShoot BTTS",
  "category": "statistical model",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://theyshoot.com/predictions/btts/"], parseTheyShoot, {});
