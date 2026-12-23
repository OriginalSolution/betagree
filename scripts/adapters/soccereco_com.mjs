import { pageAdapter } from './page.mjs';
import { parseSoccereco } from '../lib/wave6.mjs';

export const meta = {
  "id": "soccereco_com",
  "name": "Soccereco",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://www.soccereco.com/"], parseSoccereco, { timeoutMs: 15000, retries: 0 });
