import { pageAdapter } from './page.mjs';
import { parsePronometre } from '../lib/wave3.mjs';

export const meta = {
  "id": "pronometre",
  "name": "Pronomètre (FR)",
  "category": "statistical model",
  "weight": 1.05,
  "sisterGroup": "quant_megapari_family"
};
export const pull = pageAdapter(meta, ["https://pronometre.com/"], parsePronometre, {});
