import { pageAdapter } from './page.mjs';
import { parsePeakyBet } from '../lib/wave3.mjs';

export const meta = {
  "id": "peakybet",
  "name": "PeakyBet",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://peakybet.com/double-chance-predictions-today","https://peakybet.com/double-chance-predictions-tomorrow"], parsePeakyBet, {});
