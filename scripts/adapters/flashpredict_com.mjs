import { pageAdapter } from './page.mjs';
import { parseFlashPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "flashpredict_com",
  "name": "FlashPredict Over 2.5",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://flashpredict.com/over-2-5-goals"], parseFlashPredict, { timeoutMs: 15000, retries: 0 });
