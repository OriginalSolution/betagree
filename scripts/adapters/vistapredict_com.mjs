import { pageAdapter } from './page.mjs';
import { parseVistaPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "vistapredict_com",
  "name": "VistaPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://vistapredict.com/"], parseVistaPredict, { timeoutMs: 15000, retries: 0 });
