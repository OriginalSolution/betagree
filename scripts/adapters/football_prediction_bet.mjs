import { pageAdapter } from './page.mjs';
import { parseFootballPredictionBet } from '../lib/wave6.mjs';

export const meta = {
  "id": "football_prediction_bet",
  "name": "Football-Prediction.bet",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://football-prediction.bet/correct-score-predictions/"], parseFootballPredictionBet, { timeoutMs: 15000, retries: 0 });
