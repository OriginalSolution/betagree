import { pageAdapter } from './page.mjs';
import { parsePitchMaths } from '../lib/wave3.mjs';

export const meta = {
  "id": "pitchmaths",
  "name": "PitchMaths",
  "category": "statistical model",
  "weight": 1,
  "sisterGroup": "quant_megapari_family"
};
export const pull = pageAdapter(meta, ["https://pitchmaths.com/"], parsePitchMaths, {});
