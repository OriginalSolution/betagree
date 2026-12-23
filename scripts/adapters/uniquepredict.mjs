import { pageAdapter } from './page.mjs';
import { parseUniquePredict } from '../lib/wave3.mjs';

export const meta = {
  id: 'uniquepredict',
  name: 'UniquePredict',
  category: 'statistical model',
  weight: 0.95,
};
export const pull = pageAdapter(meta, ['https://uniquepredict.com/'], parseUniquePredict, { timeoutMs: 12000, retries: 1 });
