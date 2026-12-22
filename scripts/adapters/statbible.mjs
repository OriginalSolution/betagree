import { pageAdapter } from './page.mjs';
import { parseStatBible } from '../lib/wave3.mjs';

export const meta = {
  "id": "statbible",
  "name": "The Stat Bible weekly picks",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://www.thestatbible.com/blog/best-teams-to-win-this-week"], parseStatBible, {});
