import { pageAdapter } from './page.mjs';
import { parseGoodSport } from '../lib/wave3.mjs';

export const meta = {
  "id": "goodsport",
  "name": "Good-Sport.co",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://good-sport.co/"], parseGoodSport, {});
