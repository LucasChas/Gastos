/** Comprobante (foto o PDF) adjunto a un gasto. Lo ve todo el hogar. */
export interface Attachment {
  id: string;
  householdId: string;
  expenseId: string;
  /** Ruta en el depósito: <hogar>/<gasto>/<archivo>. */
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string | null;
  createdAt: string;
}

/** Archivo elegido en el celular (cámara, galería o selector de archivos), todavía sin subir. */
export interface LocalFile {
  uri: string;
  name: string;
  mimeType: string;
  /** Tamaño en bytes si el selector lo informa. */
  size?: number | null;
}

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export const ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
] as const;

export function isPdf(file: { mimeType: string }): boolean {
  return file.mimeType === 'application/pdf';
}

/** Tipo MIME a partir del nombre, para selectores que no lo informan. */
export function guessMimeType(name: string): string | null {
  const ext = name.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    heic: 'image/heic',
    heif: 'image/heif',
    pdf: 'application/pdf',
  };
  return ext ? (map[ext] ?? null) : null;
}

export function extensionFor(mimeType: string): string {
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'image/heif': 'heif',
    'application/pdf': 'pdf',
  };
  return map[mimeType] ?? 'bin';
}

/** "1,2 MB", "350 KB". */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
