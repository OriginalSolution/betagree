import { pageAdapter } from './page.mjs';
import { parsePundict } from '../lib/wave3.mjs';

export const meta = {
  "id": "pundict",
  "name": "Pundict",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://pundict.com/"], parsePundict, {});
