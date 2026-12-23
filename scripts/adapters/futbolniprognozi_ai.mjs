import { pageAdapter } from './page.mjs';
import { parseFootballPredictionsAi } from '../lib/wave5.mjs';

export const meta = {
  "id": "futbolniprognozi_ai",
  "name": "Futbolni Prognozi (BG)",
  "category": "statistical model",
  "weight": 1.05,
  "sisterGroup": "football_predictions_ai_network"
};
export const pull = pageAdapter(meta, ["https://futbolniprognozi.ai/"], parseFootballPredictionsAi, { timeoutMs: 15000, retries: 0 });
