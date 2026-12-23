import { pageAdapter } from './page.mjs';
import { parseMasterPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "masterpredict_com",
  "name": "MasterPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://masterpredict.com/"], parseMasterPredict, { timeoutMs: 15000, retries: 0 });
