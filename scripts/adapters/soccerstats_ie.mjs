import { pageAdapter } from './page.mjs';
import { parseSoccerStatsIe } from '../lib/wave3.mjs';

export const meta = {
  "id": "soccerstats_ie",
  "name": "SoccerStats.ie",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://soccerstats.ie/predictions/","https://soccerstats.ie/predictions/tomorrow/"], parseSoccerStatsIe, {});
