import { pageAdapter } from './page.mjs';
import { parseArchiveTips } from '../lib/wave5.mjs';

export const meta = {
  "id": "soccerfreetips_com",
  "name": "SoccerFreeTips",
  "category": "editorial",
  "weight": 0.85
};
export const pull = pageAdapter(meta, ["https://soccerfreetips.com/"], parseArchiveTips, { timeoutMs: 15000, retries: 0 });
