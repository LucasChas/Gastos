import {
  ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  guessMimeType,
  type Attachment,
  type LocalFile,
} from '../../domain/entities/Attachment';
import { ValidationError } from '../../domain/errors';
import type { AttachmentRepository } from '../../domain/repositories';

/** Lee los bytes de un archivo local (depende de la plataforma: celular o web). */
export type FileReader = (file: LocalFile) => Promise<ArrayBuffer>;

/** Comprobantes de un gasto: adjuntar, listar, ver y quitar. */
export class ManageAttachments {
  constructor(
    private readonly attachments: AttachmentRepository,
    private readonly readFile: FileReader,
  ) {}

  list(expenseId: string): Promise<Attachment[]> {
    return this.attachments.listForExpense(expenseId);
  }

  async attach(householdId: string, expenseId: string, file: LocalFile): Promise<Attachment> {
    const normalized = normalizeFile(file);
    const bytes = await this.readFile(normalized);
    validateSize(bytes.byteLength);
    return this.attachments.upload(householdId, expenseId, normalized, bytes);
  }

  remove(attachment: Attachment): Promise<void> {
    return this.attachments.remove(attachment);
  }

  viewUrl(attachment: Attachment): Promise<string> {
    return this.attachments.viewUrl(attachment);
  }
}

/** Completa el tipo si falta y rechaza lo que no sea foto o PDF, o lo que pase de 10 MB. */
export function normalizeFile(file: LocalFile): LocalFile {
  const mimeType = (file.mimeType || guessMimeType(file.name) || '').toLowerCase();
  if (!(ATTACHMENT_MIME_TYPES as readonly string[]).includes(mimeType)) {
    throw new ValidationError({ file: 'Sólo se pueden adjuntar fotos (JPG, PNG, HEIC) o PDF.' });
  }
  if (file.size) validateSize(file.size);
  const name = (file.name || 'comprobante').slice(0, 200);
  return { ...file, mimeType, name };
}

function validateSize(bytes: number) {
  if (bytes <= 0) throw new ValidationError({ file: 'El archivo está vacío.' });
  if (bytes > MAX_ATTACHMENT_BYTES) throw new ValidationError({ file: 'El archivo pesa más de 10 MB.' });
}
