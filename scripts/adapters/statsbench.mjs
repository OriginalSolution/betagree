import { pageAdapter } from './page.mjs';
import { parseStatsBench } from '../lib/wave3.mjs';

export const meta = {
  "id": "statsbench",
  "name": "StatsBench Correct Score",
  "category": "statistical model",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://blog.statsbench.com/correct-score-predictions/"], parseStatsBench, {});
