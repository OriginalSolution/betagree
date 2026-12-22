import { pageAdapter } from './page.mjs';
import { parseFootyMind } from '../lib/wave3.mjs';

export const meta = {
  "id": "footymind",
  "name": "FootyMind",
  "category": "editorial",
  "weight": 0.9,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.footymind.com/free-tips"], parseFootyMind, {});
