import { pageAdapter } from './page.mjs';
import { parseAiNetwork } from '../lib/wave6.mjs';

export const meta = {
  "id": "palpitesfutebolhoje_ai",
  "name": "PalpitesFutebolHoje.ai (BR)",
  "category": "statistical model",
  "weight": 1.05,
  "sisterGroup": "football_predictions_ai_network"
};
export const pull = pageAdapter(meta, ["https://palpitesfutebolhoje.ai/"], parseAiNetwork, { timeoutMs: 15000, retries: 0 });
