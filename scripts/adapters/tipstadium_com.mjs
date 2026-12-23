import { pageAdapter } from './page.mjs';
import { parseTipStadium } from '../lib/wave6.mjs';

export const meta = {
  "id": "tipstadium_com",
  "name": "TipStadium",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://tipstadium.com/"], parseTipStadium, { timeoutMs: 15000, retries: 0 });
