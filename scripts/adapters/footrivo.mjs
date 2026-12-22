import { pageAdapter } from './page.mjs';
import { parseBetaWebMr } from '../lib/wave3.mjs';

export const meta = {
  "id": "footrivo",
  "name": "Footrivo",
  "category": "statistical model",
  "weight": 0.95,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.footrivo.com/predictions/over-1-5"], parseBetaWebMr, {});
