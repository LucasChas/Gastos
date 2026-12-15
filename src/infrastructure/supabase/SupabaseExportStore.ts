import type { SupabaseClient } from '@supabase/supabase-js';
import type { ExportStore } from '../../application/ports/ExportStore';

const BUCKET = 'exports';
const LINK_SECONDS = 60 * 60;
/** Los exportados viejos (más de 1 hora) se borran al exportar de nuevo. */
const KEEP_MS = 60 * 60 * 1000;

/**
 * Exportados en el depósito privado "exports", en la carpeta del hogar. Devuelve un
 * link firmado de 1 hora que fuerza la descarga con el nombre del archivo.
 */
export class SupabaseExportStore implements ExportStore {
  constructor(private readonly db: SupabaseClient) {}

  async save(householdId: string, fileName: string, bytes: Uint8Array, contentType: string): Promise<string> {
    await this.removeOld(householdId);
    const path = `${householdId}/${Date.now()}-${fileName}`;
    const uploaded = await this.db.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: false });
    if (uploaded.error) throw new Error(`No se pudo guardar el archivo: ${uploaded.error.message}`);
    const { data, error } = await this.db.storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS, { download: fileName });
    if (error || !data) throw new Error(`No se pudo crear el link de descarga: ${error?.message ?? 'sin respuesta'}`);
    return data.signedUrl;
  }

  /** Limpieza de lo exportado antes; si falla, no impide exportar. */
  private async removeOld(householdId: string) {
    try {
      const { data } = await this.db.storage.from(BUCKET).list(householdId, { limit: 100 });
      const old = (data ?? [])
        .filter((f) => {
          const at = Number(f.name.split('-')[0]);
          return Number.isFinite(at) && Date.now() - at > KEEP_MS;
        })
        .map((f) => `${householdId}/${f.name}`);
      if (old.length) await this.db.storage.from(BUCKET).remove(old);
    } catch {
      // ignorado a propósito
    }
  }
}
