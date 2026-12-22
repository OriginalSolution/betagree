import { pageAdapter } from './page.mjs';
import { parseMatchProbs } from '../lib/wave3.mjs';

export const meta = {
  "id": "matchprobs",
  "name": "MatchProbs",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://matchprobs.com/today"], parseMatchProbs, {});
