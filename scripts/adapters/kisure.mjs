import { pageAdapter } from './page.mjs';
import { parseKisure } from '../lib/wave3.mjs';

export const meta = {
  "id": "kisure",
  "name": "Kisure Sports (KE)",
  "category": "statistical model",
  "weight": 1,
  "timeoutMs": 35000
};
export const pull = pageAdapter(meta, ["https://kisure.co.ke/football/predictions"], parseKisure, { timeoutMs: 20000 });
