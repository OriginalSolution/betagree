import { pageAdapter } from './page.mjs';
import { parseOddsFlow } from '../lib/wave3.mjs';

export const meta = {
  "id": "oddsflow",
  "name": "OddsFlow.ai",
  "category": "statistical model",
  "weight": 1.1
};
export const pull = pageAdapter(meta, ["https://www.oddsflow.ai/predictions"], parseOddsFlow, {});
