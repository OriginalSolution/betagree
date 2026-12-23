import { pageAdapter } from './page.mjs';
import { parseBetaider } from '../lib/wave6.mjs';

export const meta = {
  "id": "betaider_com",
  "name": "betaider",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://betaider.com/fixtures?sport=football"], parseBetaider, { timeoutMs: 15000, retries: 0 });
