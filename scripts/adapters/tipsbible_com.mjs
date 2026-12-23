import { pageAdapter } from './page.mjs';
import { parseTipsBible } from '../lib/wave6.mjs';

export const meta = {
  "id": "tipsbible_com",
  "name": "TipsBible",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(
  meta,
  () => {
    const today = new Date().toISOString().slice(0, 10);
    return [`https://tipsbible.com/?date=${today}`];
  },
  parseTipsBible,
  { timeoutMs: 15000, retries: 0 },
);
