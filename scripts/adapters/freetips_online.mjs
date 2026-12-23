import { pageAdapter } from './page.mjs';
import { parseArchiveTips } from '../lib/wave5.mjs';

export const meta = {
  "id": "freetips_online",
  "name": "FreeTips.online",
  "category": "editorial",
  "weight": 0.85
};
export const pull = pageAdapter(meta, ["https://freetips.online/"], parseArchiveTips, { timeoutMs: 15000, retries: 0 });
