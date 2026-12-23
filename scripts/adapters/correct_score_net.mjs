import { pageAdapter } from './page.mjs';
import { parseCorrectScoreNet } from '../lib/wave6.mjs';

export const meta = {
  "id": "correct_score_net",
  "name": "Correct-Score.net",
  "category": "statistical model",
  "weight": 1.05,
  "sisterGroup": "goalmu_correctscore"
};
export const pull = pageAdapter(meta, ["https://www.correct-score.net/en/"], parseCorrectScoreNet, { timeoutMs: 15000, retries: 0 });
