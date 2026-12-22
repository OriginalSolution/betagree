import { pageAdapter } from './page.mjs';
import { parseBetaWebNpw } from '../lib/wave3.mjs';

export const meta = {
  "id": "oddsbrio",
  "name": "OddsBrio",
  "category": "editorial",
  "weight": 0.9,
  "sisterGroup": "beta_web_network"
};
export const pull = pageAdapter(meta, ["https://www.oddsbrio.com/predictions-today"], parseBetaWebNpw, {});
