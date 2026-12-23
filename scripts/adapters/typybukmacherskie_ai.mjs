import { pageAdapter } from './page.mjs';
import { parseAiNetwork } from '../lib/wave6.mjs';

export const meta = {
  "id": "typybukmacherskie_ai",
  "name": "TypyBukmacherskie.ai (PL)",
  "category": "statistical model",
  "weight": 1.05,
  "sisterGroup": "football_predictions_ai_network"
};
export const pull = pageAdapter(meta, ["https://typybukmacherskie.ai/"], parseAiNetwork, { timeoutMs: 15000, retries: 0 });
