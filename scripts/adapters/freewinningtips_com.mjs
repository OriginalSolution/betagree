import { pageAdapter } from './page.mjs';
import { parseFreeWinningTips } from '../lib/wave6.mjs';

export const meta = {
  "id": "freewinningtips_com",
  "name": "FreeWinningTips",
  "category": "editorial",
  "weight": 0.95,
  "sisterGroup": "pitchpredictions_json_template"
};
export const pull = pageAdapter(meta, ["https://www.freewinningtips.com/"], parseFreeWinningTips, { timeoutMs: 15000, retries: 0 });
