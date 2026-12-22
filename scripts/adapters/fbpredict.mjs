import { pageAdapter } from './page.mjs';
import { parseBetaWebFm } from '../lib/wave3.mjs';

export const meta = {
  "id": "fbpredict",
  "name": "FBPredict",
  "category": "editorial",
  "weight": 0.9,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.fbpredict.com/predictions"], parseBetaWebFm, {});
