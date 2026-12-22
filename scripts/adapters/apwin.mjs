import { pageAdapter } from './page.mjs';
import { parseApwin } from '../lib/wave3.mjs';

export const meta = {
  "id": "apwin",
  "name": "APWin",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://www.apwin.com/predictions/"], parseApwin, {});
