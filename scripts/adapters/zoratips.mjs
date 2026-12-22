import { pageAdapter } from './page.mjs';
import { parseZoraTips } from '../lib/wave3.mjs';

export const meta = {
  "id": "zoratips",
  "name": "ZoraTips",
  "category": "editorial",
  "weight": 0.9,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.zoratips.com/"], parseZoraTips, {});
