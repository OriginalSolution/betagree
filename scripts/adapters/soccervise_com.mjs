import { pageAdapter } from './page.mjs';
import { parseSoccerVise } from '../lib/wave5.mjs';

export const meta = {
  "id": "soccervise_com",
  "name": "SoccerVise",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://soccervise.com/"], parseSoccerVise, { timeoutMs: 15000, retries: 0 });
