import { pageAdapter } from './page.mjs';
import { parseBankerTips } from '../lib/wave3.mjs';

export const meta = {
  "id": "bankertips",
  "name": "BankerTips.net",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://bankertips.net/predictions","https://bankertips.net/predictions/tomorrow"], parseBankerTips, {});
