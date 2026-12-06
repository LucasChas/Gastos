import { File } from 'expo-file-system';
import type { LocalFile } from '../../domain/entities/Attachment';

/** Android/iOS: lee el archivo elegido (cámara, galería o documentos) con expo-file-system. */
export async function readFileBytes(file: LocalFile): Promise<ArrayBuffer> {
  return new File(file.uri).arrayBuffer();
}
