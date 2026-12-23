import { pageAdapter } from './page.mjs';
import { parseEmpirePredictions } from '../lib/wave5.mjs';

export const meta = {
  "id": "empirepredictions_com",
  "name": "Empire Predictions",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://empirepredictions.com/"], parseEmpirePredictions, { timeoutMs: 15000, retries: 0 });
