import { pageAdapter } from './page.mjs';
import { parsePicksBible } from '../lib/wave3.mjs';

export const meta = {
  "id": "picksbible",
  "name": "PicksBible",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://picksbible.com/double-chance-predictions-today"], parsePicksBible, {});
