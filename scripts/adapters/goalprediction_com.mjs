import { pageAdapter } from './page.mjs';
import { parseGoalPrediction } from '../lib/wave6.mjs';

export const meta = {
  "id": "goalprediction_com",
  "name": "GoalPrediction",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://goalprediction.com/"], parseGoalPrediction, { timeoutMs: 15000, retries: 0 });
