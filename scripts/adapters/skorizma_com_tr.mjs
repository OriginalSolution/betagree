import { pageAdapter } from './page.mjs';
import { parseSkorizma } from '../lib/wave6.mjs';

export const meta = {
  "id": "skorizma_com_tr",
  "name": "Skorizma (TR)",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://skorizma.com.tr/en/"], parseSkorizma, { timeoutMs: 15000, retries: 0 });
