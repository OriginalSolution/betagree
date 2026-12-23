import { pageAdapter } from './page.mjs';
import { parseMrSuperTips } from '../lib/wave3.mjs';

export const meta = {
  id: 'mrsupertips',
  name: 'MrSuperTips',
  category: 'statistical model',
  weight: 0.95,
};
export const pull = pageAdapter(meta, ['https://www.mrsupertips.com/predictions'], parseMrSuperTips, { timeoutMs: 12000, retries: 1 });
