import { pageAdapter } from './page.mjs';
import { parseZort } from '../lib/wave3.mjs';

export const meta = {
  "id": "zort",
  "name": "Zort",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://zort-app.com/predictions/","https://zort-app.com/predictions/tomorrow/"], parseZort, {});
