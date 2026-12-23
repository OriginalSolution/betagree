import { pageAdapter } from './page.mjs';
import { parseProvaPicks } from '../lib/wave6.mjs';

export const meta = {
  "id": "provapicks_com",
  "name": "Prova Picks",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://provapicks.com/"], parseProvaPicks, { timeoutMs: 15000, retries: 0 });
