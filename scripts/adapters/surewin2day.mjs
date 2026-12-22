import { pageAdapter } from './page.mjs';
import { parseSureWin2Day } from '../lib/wave3.mjs';

export const meta = {
  "id": "surewin2day",
  "name": "SureWin2Day",
  "category": "statistical model",
  "weight": 1
};
export const pull = pageAdapter(meta, ["https://surewin2day.com/sure-bet-today/"], parseSureWin2Day, {});
