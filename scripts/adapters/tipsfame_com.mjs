import { pageAdapter } from './page.mjs';
import { parseTipsFame } from '../lib/wave5.mjs';

export const meta = {
  "id": "tipsfame_com",
  "name": "TipsFame",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://tipsfame.com/"], parseTipsFame, { timeoutMs: 15000, retries: 0 });
