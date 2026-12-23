import { pageAdapter } from './page.mjs';
import { parseFooteo } from '../lib/wave6.mjs';

export const meta = {
  "id": "footeoplay_com",
  "name": "Footeo",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://footeoplay.com/predictions/free-pick"], parseFooteo, { timeoutMs: 15000, retries: 0 });
