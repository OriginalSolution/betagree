import { pageAdapter } from './page.mjs';
import { parseAllSportsPredict } from '../lib/wave3.mjs';

export const meta = {
  "id": "allsportspredict",
  "name": "AllSportsPredict",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://www.allsportspredict.com/football"], parseAllSportsPredict, {});
