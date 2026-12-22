import { pageAdapter } from './page.mjs';
import { parseGoalVertex } from '../lib/wave3.mjs';

export const meta = {
  "id": "goalvertex",
  "name": "GoalVertex",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://goalvertex.com/football-predictions-today"], parseGoalVertex, {});
