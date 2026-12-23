import { pageAdapter } from './page.mjs';
import { parseDimers } from '../lib/wave6.mjs';

export const meta = {
  "id": "dimers_com",
  "name": "Dimers EPL model",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://www.dimers.com/bet-hub/epl/schedule"], parseDimers, { timeoutMs: 15000, retries: 0 });
