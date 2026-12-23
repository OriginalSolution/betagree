import { pageAdapter } from './page.mjs';
import { parseFootballSignal } from '../lib/wave6.mjs';

export const meta = {
  "id": "thefootballsignal_com",
  "name": "The Football Signal",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://thefootballsignal.com/"], parseFootballSignal, { timeoutMs: 15000, retries: 0 });
