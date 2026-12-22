import { pageAdapter } from './page.mjs';
import { parseAccuratePredict } from '../lib/wave3.mjs';

export const meta = {
  "id": "accuratepredict",
  "name": "AccuratePredict",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://accuratepredict.com/today-football-predictions"], parseAccuratePredict, {});
