import { pageAdapter } from './page.mjs';
import { parseSureGoalBet } from '../lib/wave6.mjs';

export const meta = {
  "id": "suregoalbet_com",
  "name": "SureGoalBet",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://suregoalbet.com/"], parseSureGoalBet, { timeoutMs: 15000, retries: 0 });
