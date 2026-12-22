import { pageAdapter } from './page.mjs';
import { parsePronosticosMx } from '../lib/wave3.mjs';

export const meta = {
  "id": "pronosticosdeportivos_mx",
  "name": "Pronósticos Deportivos MX",
  "category": "editorial",
  "weight": 0.9
};
export const pull = pageAdapter(meta, ["https://pronosticos-deportivos.com.mx/liga-mx/"], parsePronosticosMx, {});
