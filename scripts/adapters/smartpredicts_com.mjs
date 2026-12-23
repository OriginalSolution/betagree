import { pageAdapter } from './page.mjs';
import { parseSmartPredicts } from '../lib/wave5.mjs';

export const meta = {
  "id": "smartpredicts_com",
  "name": "SmartPredicts",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://smartpredicts.com/"], parseSmartPredicts, { timeoutMs: 15000, retries: 0 });
