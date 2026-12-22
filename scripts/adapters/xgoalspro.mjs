import { pageAdapter } from './page.mjs';
import { parseXgoalsPro } from '../lib/wave3.mjs';

export const meta = {
  "id": "xgoalspro",
  "name": "xGoalsPro xG Daily",
  "category": "statistical model",
  "weight": 1.05,
  "timeoutMs": 40000
};
export const pull = pageAdapter(meta, () => {
    const days = [];
    const now = new Date();
    for (let i = 0; i < 2; i++) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i));
      days.push('https://xgoalspro.com/football/xg-daily/' + d.toISOString().slice(0, 10) + '/');
    }
    return days;
  }, parseXgoalsPro, { timeoutMs: 20000 });
