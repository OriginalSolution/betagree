import { pageAdapter } from './page.mjs';
import { parseTipsPrediction } from '../lib/wave5.mjs';

export const meta = {
  "id": "tipsprediction_com",
  "name": "Tips Prediction",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://tipsprediction.com/"], parseTipsPrediction, { timeoutMs: 15000, retries: 0 });
