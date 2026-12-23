import { pageAdapter } from './page.mjs';
import { parseEkeTips } from '../lib/wave5.mjs';

export const meta = {
  "id": "eketips_com",
  "name": "EkeTips Double Chance",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://eketips.com/double-chance-predictions"], parseEkeTips, { timeoutMs: 15000, retries: 0 });
