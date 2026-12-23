import { pageAdapter } from './page.mjs';
import { parseChampSquads } from '../lib/wave6.mjs';

export const meta = {
  "id": "champsquads_com",
  "name": "ChampSquads weekly predictions",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://champsquads.com/predictions/"], parseChampSquads, { timeoutMs: 15000, retries: 0 });
