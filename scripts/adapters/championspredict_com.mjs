import { pageAdapter } from './page.mjs';
import { parseChampionsPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "championspredict_com",
  "name": "ChampionsPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://championspredict.com/"], parseChampionsPredict, { timeoutMs: 15000, retries: 0 });
