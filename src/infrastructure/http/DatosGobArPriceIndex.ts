import type { PriceIndexSource } from '../../application/ports/PriceIndexSource';
import type { PriceIndex } from '../../domain/services/PriceIndex';

/** IPC Nivel General Nacional, base dic-2016 (INDEC), serie pública de datos.gob.ar. */
const SERIES = '148.3_INIVELNAL_DICI_M_26';
const URL = `https://apis.datos.gob.ar/series/api/series/?ids=${SERIES}&start_date=2016-12-01&limit=1000&format=json`;

/** Lee el IPC de la API pública de series de tiempo (sin clave, permite CORS). */
export class DatosGobArPriceIndex implements PriceIndexSource {
  constructor(private readonly fetchFn: typeof fetch = (...args) => fetch(...args)) {}

  async fetch(): Promise<PriceIndex> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await this.fetchFn(URL, { signal: controller.signal });
      if (!res.ok) throw new Error(`El INDEC respondió ${res.status}`);
      const body = (await res.json()) as { data?: [string, number | null][] };
      const index = new Map<string, number>();
      for (const [date, value] of body.data ?? []) {
        if (typeof value === 'number' && value > 0) index.set(date.slice(0, 7), value);
      }
      if (!index.size) throw new Error('El INDEC no devolvió datos del IPC');
      return index;
    } finally {
      clearTimeout(timer);
    }
  }
}
