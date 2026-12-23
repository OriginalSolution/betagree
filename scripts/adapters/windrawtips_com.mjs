import { pageAdapter } from './page.mjs';
import { parseWinDrawTips } from '../lib/wave6.mjs';

export const meta = {
  "id": "windrawtips_com",
  "name": "WinDrawTips",
  "category": "editorial",
  "weight": 0.95
};
export const pull = pageAdapter(meta, ["https://windrawtips.com/"], parseWinDrawTips, { timeoutMs: 15000, retries: 0 });
