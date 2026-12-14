import type { LocalFile } from '../../domain/entities/Attachment';

/** Web: los selectores devuelven una URL blob:/data: que se lee con fetch. */
export async function readFileBytes(file: LocalFile): Promise<ArrayBuffer> {
  const response = await fetch(file.uri);
  return response.arrayBuffer();
}
