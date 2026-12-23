import { pageAdapter } from './page.mjs';
import { parseFootballXray } from '../lib/wave6.mjs';

export const meta = {
  "id": "footballxray_com",
  "name": "Football X-Ray",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://footballxray.com/"], parseFootballXray, { timeoutMs: 15000, retries: 0 });
