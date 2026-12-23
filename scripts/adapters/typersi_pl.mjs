import { pageAdapter } from './page.mjs';
import { parseTypersi } from '../lib/wave6.mjs';

export const meta = {
  "id": "typersi_pl",
  "name": "Typersi (PL tipster rankings)",
  "category": "editorial",
  "weight": 0.8
};
export const pull = pageAdapter(meta, ["https://typersi.pl/"], parseTypersi, { timeoutMs: 15000, retries: 0 });
