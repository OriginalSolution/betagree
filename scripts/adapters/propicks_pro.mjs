import { pageAdapter } from './page.mjs';
import { parseArchiveTips } from '../lib/wave5.mjs';

export const meta = {
  "id": "propicks_pro",
  "name": "Pro Picks",
  "category": "editorial",
  "weight": 0.85
};
export const pull = pageAdapter(meta, ["https://propicks.pro/"], parseArchiveTips, { timeoutMs: 15000, retries: 0 });
