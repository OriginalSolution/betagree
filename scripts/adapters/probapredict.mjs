import { pageAdapter } from './page.mjs';
import { parseProbaPredict } from '../lib/wave3.mjs';

export const meta = {
  "id": "probapredict",
  "name": "ProbaPredict",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://probapredict.app/predictions/today"], parseProbaPredict, {});
