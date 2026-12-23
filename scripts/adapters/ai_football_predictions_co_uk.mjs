import { pageAdapter } from './page.mjs';
import { parseAiFootballUk } from '../lib/wave6.mjs';

export const meta = {
  "id": "ai_football_predictions_co_uk",
  "name": "AI Football Predictions (.co.uk)",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://ai-football-predictions.co.uk/"], parseAiFootballUk, { timeoutMs: 15000, retries: 0 });
