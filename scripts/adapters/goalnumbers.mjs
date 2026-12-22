import { pageAdapter } from './page.mjs';
import { parseBetaWebMr } from '../lib/wave3.mjs';

export const meta = {
  "id": "goalnumbers",
  "name": "GoalNumbers",
  "category": "statistical model",
  "weight": 1.05,
  "sisterGroup": "blessed_digital_ilorin"
};
export const pull = pageAdapter(meta, ["https://www.goalnumbers.com/predictions"], parseBetaWebMr, {});
