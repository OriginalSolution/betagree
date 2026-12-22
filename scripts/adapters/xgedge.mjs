import { pageAdapter } from './page.mjs';
import { parseXgEdge } from '../lib/wave3.mjs';

export const meta = {
  "id": "xgedge",
  "name": "xgEdge",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://xg-edge.com/matches"], parseXgEdge, {});
