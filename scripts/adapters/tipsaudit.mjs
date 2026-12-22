import { pageAdapter } from './page.mjs';
import { parseTipsAudit } from '../lib/wave3.mjs';

export const meta = {
  "id": "tipsaudit",
  "name": "TipsAudit fair odds",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://tipsaudit.com/football-predictions-today","https://tipsaudit.com/football-predictions-tomorrow"], parseTipsAudit, {});
