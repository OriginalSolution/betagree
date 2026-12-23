import { pageAdapter } from './page.mjs';
import { parseOddSlot } from '../lib/wave6.mjs';

export const meta = {
  "id": "oddslot_com",
  "name": "OddSlot (PT-BR)",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://oddslot.com/br/palpites/"], parseOddSlot, { timeoutMs: 15000, retries: 0 });
