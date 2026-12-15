import type { PriceIndex } from '../../domain/services/PriceIndex';

/** De dónde sale el IPC (INDEC vía datos.gob.ar). */
export interface PriceIndexSource {
  fetch(): Promise<PriceIndex>;
}
