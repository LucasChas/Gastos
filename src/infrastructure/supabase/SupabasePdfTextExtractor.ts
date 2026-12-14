import type { SupabaseClient } from '@supabase/supabase-js';
import type { PdfTextExtractor } from '../../adapters/ingestion/automated/PdfParserAdapter';
import { MAX_ATTACHMENT_BYTES } from '../../domain/entities/Attachment';
import { ValidationError } from '../../domain/errors';
import type { FileReader } from '../../application/use-cases/ManageAttachments';
import { toBase64 } from '../files/base64';

/**
 * Extrae el texto del PDF en la Edge Function `pdf-text` (pdf.js no corre en el
 * celular). Se manda en base64 dentro de JSON: funciona igual en Android, iOS y web.
 */
export class SupabasePdfTextExtractor implements PdfTextExtractor {
  constructor(
    private readonly db: SupabaseClient,
    private readonly readFile: FileReader,
  ) {}

  async extractText(fileUri: string, options?: { password?: string }): Promise<string> {
    const bytes = await this.readFile({ uri: fileUri, name: 'documento.pdf', mimeType: 'application/pdf' });
    if (bytes.byteLength > MAX_ATTACHMENT_BYTES) throw new ValidationError({ file: 'El PDF supera los 10 MB.' });
    const { data, error } = await this.db.functions.invoke<{ text: string }>('pdf-text', {
      body: { pdf: toBase64(bytes), password: options?.password },
    });
    if (error) throw new Error(await functionErrorMessage(error));
    if (!data?.text) throw new Error('No se pudo leer el PDF.');
    return data.text;
  }
}

/** La función responde { error } con un mensaje en castellano; si no, uno genérico. */
async function functionErrorMessage(error: unknown): Promise<string> {
  const context = (error as { context?: Response }).context;
  try {
    const body = context ? await context.json() : null;
    if (body?.error) return body.error as string;
  } catch {
    // respuesta sin JSON
  }
  return 'No se pudo leer el PDF. Revisá la conexión e intentá de nuevo.';
}
