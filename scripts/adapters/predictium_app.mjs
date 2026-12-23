import { pageAdapter } from './page.mjs';
import { parsePredictium } from '../lib/wave6.mjs';

export const meta = {
  "id": "predictium_app",
  "name": "Predictium (Monte Carlo)",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://predictium.app/en/predictions"], parsePredictium, { timeoutMs: 15000, retries: 0 });
