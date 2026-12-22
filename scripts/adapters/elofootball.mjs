import { pageAdapter } from './page.mjs';
import { parseEloFootball } from '../lib/wave3.mjs';

export const meta = {
  "id": "elofootball",
  "name": "EloFootball",
  "category": "statistical model",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://www.elofootball.com/"], parseEloFootball, {});
