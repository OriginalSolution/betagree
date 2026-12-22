import { pageAdapter } from './page.mjs';
import { parseSafeOdds } from '../lib/wave3.mjs';

export const meta = {
  "id": "safeodds",
  "name": "SafeOdds Football Tips",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://www.safeoddsfootballtips.com/predictions/today/"], parseSafeOdds, {});
