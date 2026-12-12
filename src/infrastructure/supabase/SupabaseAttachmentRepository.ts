import type { SupabaseClient } from '@supabase/supabase-js';
import { extensionFor, type Attachment, type LocalFile } from '../../domain/entities/Attachment';
import type { AttachmentRepository } from '../../domain/repositories';

const BUCKET = 'receipts';
const VIEW_URL_SECONDS = 60 * 60;

interface AttachmentRow {
  id: string;
  household_id: string;
  expense_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by: string | null;
  created_at: string;
}

const toAttachment = (r: AttachmentRow): Attachment => ({
  id: r.id,
  householdId: r.household_id,
  expenseId: r.expense_id,
  storagePath: r.storage_path,
  fileName: r.file_name,
  mimeType: r.mime_type,
  sizeBytes: r.size_bytes,
  uploadedBy: r.uploaded_by,
  createdAt: r.created_at,
});

/** Nombre único del archivo en el depósito (no hace falta que sea un UUID). */
function uniqueName(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export class SupabaseAttachmentRepository implements AttachmentRepository {
  constructor(private readonly db: SupabaseClient) {}

  async listForExpense(expenseId: string): Promise<Attachment[]> {
    const { data, error } = await this.db
      .from('expense_attachments')
      .select('*')
      .eq('expense_id', expenseId)
      .order('created_at');
    if (error) throw new Error(error.message);
    return (data as AttachmentRow[]).map(toAttachment);
  }

  async upload(householdId: string, expenseId: string, file: LocalFile, bytes: ArrayBuffer): Promise<Attachment> {
    const path = `${householdId}/${expenseId}/${uniqueName()}.${extensionFor(file.mimeType)}`;
    const uploaded = await this.db.storage.from(BUCKET).upload(path, bytes, { contentType: file.mimeType, upsert: false });
    if (uploaded.error) throw new Error(uploaded.error.message);

    const { data, error } = await this.db
      .from('expense_attachments')
      .insert({
        household_id: householdId,
        expense_id: expenseId,
        storage_path: path,
        file_name: file.name,
        mime_type: file.mimeType,
        size_bytes: bytes.byteLength,
      })
      .select()
      .single();
    if (error) {
      // Sin registro el archivo quedaría huérfano: se borra.
      await this.db.storage.from(BUCKET).remove([path]);
      throw new Error(error.message);
    }
    return toAttachment(data as AttachmentRow);
  }

  async remove(attachment: Attachment): Promise<void> {
    const removed = await this.db.storage.from(BUCKET).remove([attachment.storagePath]);
    if (removed.error) throw new Error(removed.error.message);
    const { error } = await this.db.from('expense_attachments').delete().eq('id', attachment.id);
    if (error) throw new Error(error.message);
  }

  async viewUrl(attachment: Attachment): Promise<string> {
    const { data, error } = await this.db.storage.from(BUCKET).createSignedUrl(attachment.storagePath, VIEW_URL_SECONDS);
    if (error || !data) throw new Error(error?.message ?? 'No se pudo abrir el comprobante');
    return data.signedUrl;
  }
}

/**
 * Al borrar la cuenta del último miembro se borra el hogar entero: antes hay que
 * borrar sus archivos del depósito (la base no puede borrarlos sola).
 */
export async function removeFilesOfHouseholdsLeftEmpty(db: SupabaseClient, userId: string): Promise<void> {
  const { data: memberships } = await db.from('household_members').select('household_id').eq('user_id', userId);
  for (const { household_id } of (memberships ?? []) as { household_id: string }[]) {
    const { count } = await db
      .from('household_members')
      .select('user_id', { count: 'exact', head: true })
      .eq('household_id', household_id);
    if (count !== 1) continue;
    const { data: files } = await db.from('expense_attachments').select('storage_path').eq('household_id', household_id);
    const paths = ((files ?? []) as { storage_path: string }[]).map((f) => f.storage_path);
    for (let i = 0; i < paths.length; i += 100) {
      await db.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    }
  }
}
