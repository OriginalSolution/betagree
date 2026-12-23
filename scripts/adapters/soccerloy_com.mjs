import { pageAdapter } from './page.mjs';
import { parseSoccerLoy } from '../lib/wave5.mjs';

export const meta = {
  "id": "soccerloy_com",
  "name": "SoccerLoy",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://soccerloy.com/"], parseSoccerLoy, { timeoutMs: 15000, retries: 0 });
