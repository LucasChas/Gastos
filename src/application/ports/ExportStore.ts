/**
 * Guarda un archivo exportado y devuelve un link de descarga temporal (1 hora),
 * para abrirlo en el navegador del celular sin módulos nativos (X4 B).
 */
export interface ExportStore {
  save(householdId: string, fileName: string, bytes: Uint8Array, contentType: string): Promise<string>;
}
