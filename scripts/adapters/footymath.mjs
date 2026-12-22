import { pageAdapter } from './page.mjs';
import { parseFootyMath } from '../lib/wave3.mjs';

export const meta = {
  "id": "footymath",
  "name": "FootyMath",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://footymath.com/"], parseFootyMath, {});
