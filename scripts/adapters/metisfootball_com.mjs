import { pageAdapter } from './page.mjs';
import { parseMetisFootball } from '../lib/wave6.mjs';

export const meta = {
  "id": "metisfootball_com",
  "name": "Metis Football",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://metisfootball.com/matches"], parseMetisFootball, { timeoutMs: 15000, retries: 0 });
