import { pageAdapter } from './page.mjs';
import { parseAmazingStakes } from '../lib/wave3.mjs';

export const meta = {
  "id": "amazingstakes",
  "name": "AmazingStakes",
  "category": "statistical model",
  "weight": 0.95,
  "sisterGroup": "blessed_digital_ilorin"
};
export const pull = pageAdapter(meta, ["https://www.amazingstakes.com/"], parseAmazingStakes, {});
