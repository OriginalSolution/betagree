import { pageAdapter } from './page.mjs';
import { parseScoreOrion } from '../lib/wave3.mjs';

export const meta = {
  "id": "scoreorion",
  "name": "ScoreOrion",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://scoreorion.com/predictions"], parseScoreOrion, {});
