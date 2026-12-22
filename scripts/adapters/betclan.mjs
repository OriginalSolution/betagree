import { pageAdapter } from './page.mjs';
import { parseBetClanList, parseBetClanDetail } from '../lib/wave3.mjs';

export const meta = {
  timeoutMs: 50000,
  "id": "betclan",
  "name": "BetClan",
  "category": "statistical model",
  "weight": 0.95,
  "sisterGroup": "siron_apps"
};
export const pull = pageAdapter(meta, ["https://www.betclan.com/todays-football-predictions/"], () => [], { details: { extractLinks: parseBetClanList, parseDetail: parseBetClanDetail, limit: 20 } });
