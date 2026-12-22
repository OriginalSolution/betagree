import { pageAdapter } from './page.mjs';
import { parseBetaWebNpw } from '../lib/wave3.mjs';

export const meta = {
  "id": "90predict",
  "name": "90Predict",
  "category": "statistical model",
  "weight": 0.95,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.90predict.com/"], parseBetaWebNpw, {});
