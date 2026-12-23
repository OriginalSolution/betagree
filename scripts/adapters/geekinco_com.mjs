import { pageAdapter } from './page.mjs';
import { parseGeekinco } from '../lib/wave6.mjs';

export const meta = {
  "id": "geekinco_com",
  "name": "Geekinco",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://geekinco.com/"], parseGeekinco, { timeoutMs: 15000, retries: 0 });
