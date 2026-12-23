import { pageAdapter } from './page.mjs';
import { parseMintscore } from '../lib/wave6.mjs';

export const meta = {
  "id": "mintscore_com_ng",
  "name": "Mintscore (Nigeria)",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://www.mintscore.com.ng/"], parseMintscore, { timeoutMs: 15000, retries: 0 });
