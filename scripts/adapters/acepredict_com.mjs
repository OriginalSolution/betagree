import { pageAdapter } from './page.mjs';
import { parseAcePredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "acepredict_com",
  "name": "AcePredict",
  "category": "editorial",
  "weight": 0.95,
  "sisterGroup": "acepredict_victoryscores"
};
export const pull = pageAdapter(meta, ["https://acepredict.com/"], parseAcePredict, { timeoutMs: 15000, retries: 0 });
