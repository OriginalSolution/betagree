import { pageAdapter } from './page.mjs';
import { parsePronosticiDomani } from '../lib/wave3.mjs';

export const meta = {
  "id": "pronosticidomani",
  "name": "PronosticiDomani (IT)",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://pronosticidomani.com/"], parsePronosticiDomani, {});
