import { pageAdapter } from './page.mjs';
import { parseScoreProb } from '../lib/wave3.mjs';

export const meta = {
  "id": "scoreprob",
  "name": "ScoreProb",
  "category": "statistical model",
  "weight": 1.1
};
export const pull = pageAdapter(meta, ["https://scoreprob.com/"], parseScoreProb, {});
