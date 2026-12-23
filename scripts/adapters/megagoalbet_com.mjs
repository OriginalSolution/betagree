import { pageAdapter } from './page.mjs';
import { parseMegaGoalBet } from '../lib/wave6.mjs';

export const meta = {
  "id": "megagoalbet_com",
  "name": "MegaGoalBet",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://megagoalbet.com/"], parseMegaGoalBet, { timeoutMs: 15000, retries: 0 });
