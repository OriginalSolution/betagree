import { pageAdapter } from './page.mjs';
import { parseUtabiri } from '../lib/wave6.mjs';

export const meta = {
  "id": "utabiri_net",
  "name": "Utabiri (Kenya)",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://utabiri.net/predictions"], parseUtabiri, { timeoutMs: 15000, retries: 0 });
