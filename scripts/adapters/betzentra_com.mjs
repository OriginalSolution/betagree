import { pageAdapter } from './page.mjs';
import { parseBetzentra } from '../lib/wave6.mjs';

export const meta = {
  "id": "betzentra_com",
  "name": "Betzentra",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://betzentra.com/"], parseBetzentra, { timeoutMs: 15000, retries: 0 });
