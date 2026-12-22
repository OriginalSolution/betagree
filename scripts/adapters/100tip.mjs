import { pageAdapter } from './page.mjs';
import { parse100Tip } from '../lib/wave3.mjs';

export const meta = {
  "id": "100tip",
  "name": "100Tip",
  "category": "statistical model",
  "weight": 1.05,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.100tip.com/todays-tips"], parse100Tip, {});
