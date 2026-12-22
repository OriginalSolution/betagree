import { pageAdapter } from './page.mjs';
import { parseBettingTipsToday } from '../lib/wave3.mjs';

export const meta = {
  "id": "bettingtipstoday",
  "name": "BettingTips.today",
  "category": "statistical model",
  "weight": 0.9,
  "sisterGroup": "siron_apps"
};
export const pull = pageAdapter(meta, ["https://www.bettingtips.today/1x2-betting-tips/"], parseBettingTipsToday, {});
