import { pageAdapter } from './page.mjs';
import { parseSoccerBets } from '../lib/wave3.mjs';

export const meta = {
  "id": "soccerbets",
  "name": "SoccerBets",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://soccerbets.com/predictions/"], parseSoccerBets, {});
