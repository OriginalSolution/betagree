import { pageAdapter } from './page.mjs';
import { parseScoreBet24 } from '../lib/wave3.mjs';

export const meta = {
  "id": "scorebet24",
  "name": "ScoreBet24",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://scorebet24.com/1x2-mathematical-football-predictions/"], parseScoreBet24, {});
