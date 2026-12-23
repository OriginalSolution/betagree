import { pageAdapter } from './page.mjs';
import { parseBetweysure } from '../lib/wave5.mjs';

export const meta = {
  "id": "betweysure_com",
  "name": "Betweysure",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://betweysure.com/"], parseBetweysure, { timeoutMs: 15000, retries: 0 });
