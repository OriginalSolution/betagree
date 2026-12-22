import { pageAdapter } from './page.mjs';
import { parseBetaWebFm } from '../lib/wave3.mjs';

export const meta = {
  "id": "accuratetip",
  "name": "AccurateTip",
  "category": "statistical model",
  "weight": 0.95,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.accuratetip.com/today-predictions"], parseBetaWebFm, {});
