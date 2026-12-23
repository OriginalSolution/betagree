import { pageAdapter } from './page.mjs';
import { parse100Predict } from '../lib/wave5.mjs';

export const meta = {
  "id": "100predict_com",
  "name": "100Predict",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://100predict.com/"], parse100Predict, { timeoutMs: 15000, retries: 0 });
