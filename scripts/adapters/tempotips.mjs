import { pageAdapter } from './page.mjs';
import { parseTempoTips } from '../lib/wave3.mjs';

export const meta = {
  "id": "tempotips",
  "name": "TempoTips",
  "category": "statistical model",
  "weight": 1,
  "sisterGroup": "primatips_tempotips"
};
export const pull = pageAdapter(meta, ["https://tempotips.com/"], parseTempoTips, {});
