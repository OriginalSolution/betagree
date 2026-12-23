import { pageAdapter } from './page.mjs';
import { parseSoccerLegit } from '../lib/wave6.mjs';

export const meta = {
  "id": "soccerlegit_com",
  "name": "SoccerLegit",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://soccerlegit.com/"], parseSoccerLegit, { timeoutMs: 15000, retries: 0 });
