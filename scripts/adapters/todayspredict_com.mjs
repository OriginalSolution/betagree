import { pageAdapter } from './page.mjs';
import { parseTodaysPredict } from '../lib/wave5.mjs';

export const meta = {
  "id": "todayspredict_com",
  "name": "TodaysPredict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://todayspredict.com/"], parseTodaysPredict, { timeoutMs: 15000, retries: 0 });
