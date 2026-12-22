import { pageAdapter } from './page.mjs';
import { parseDicasBet } from '../lib/wave3.mjs';

export const meta = {
  "id": "dicasbet",
  "name": "DicasBet (BR)",
  "category": "statistical model",
  "weight": 1.05
};
export const pull = pageAdapter(meta, ["https://dicasbet.com.br/lista-do-dia/","https://dicasbet.com.br/lista-de-amanha/"], parseDicasBet, {});
