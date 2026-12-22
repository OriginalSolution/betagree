import { pageAdapter } from './page.mjs';
import { parseFootballAnalytics } from '../lib/wave3.mjs';

export const meta = {
  "id": "footballanalytics",
  "name": "Football Analytics open data",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://footballanalytics.pro/data/upcoming.json"], parseFootballAnalytics, {});
