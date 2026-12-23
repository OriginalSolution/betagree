import { pageAdapter } from './page.mjs';
import { parseTodayBettingTips } from '../lib/wave5.mjs';

export const meta = {
  "id": "todaybettingtips_com",
  "name": "Today Betting Tips",
  "category": "statistical model",
  "weight": 1.05,
  "sisterGroup": "todaybettingtips_todayfootballpredict"
};
export const pull = pageAdapter(meta, ["https://todaybettingtips.com/"], parseTodayBettingTips, { timeoutMs: 15000, retries: 0 });
