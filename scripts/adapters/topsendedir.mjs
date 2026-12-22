import { pageAdapter } from './page.mjs';
import { parseTopSendedir } from '../lib/wave3.mjs';

export const meta = {
  "id": "topsendedir",
  "name": "TopSendedir (TR/EN)",
  "category": "statistical model",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://topsendedir.com/en/tips/over-2-5-goals"], parseTopSendedir, {});
