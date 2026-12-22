import { pageAdapter } from './page.mjs';
import { parseSoloPredict } from '../lib/wave3.mjs';

export const meta = {
  "id": "solopredict",
  "name": "SoloPredict",
  "category": "editorial",
  "weight": 0.85
};
export const pull = pageAdapter(meta, ["https://solopredict.com/"], parseSoloPredict, {});
