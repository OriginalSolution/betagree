import { pageAdapter } from './page.mjs';
import { parseTipsQuant } from '../lib/wave3.mjs';

export const meta = {
  "id": "tipsquant",
  "name": "TipsQuant",
  "category": "statistical model",
  "weight": 1,
  "sisterGroup": "quant_megapari_family"
};
export const pull = pageAdapter(meta, ["https://tipsquant.com/"], parseTipsQuant, {});
