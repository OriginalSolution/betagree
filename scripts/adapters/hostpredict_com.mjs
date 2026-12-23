import { pageAdapter } from './page.mjs';
import { parseHostPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "hostpredict_com",
  "name": "HostPredict",
  "category": "editorial",
  "weight": 0.85
};
export const pull = pageAdapter(meta, ["https://hostpredict.com/"], parseHostPredict, { timeoutMs: 15000, retries: 0 });
