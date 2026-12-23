import { pageAdapter } from './page.mjs';
import { parse254SureTip } from '../lib/wave5.mjs';

export const meta = {
  "id": "254suretip_com",
  "name": "254 Sure Tip",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://254suretip.com/"], parse254SureTip, { timeoutMs: 15000, retries: 0 });
