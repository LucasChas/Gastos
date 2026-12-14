import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { guessMimeType, type LocalFile } from '../../domain/entities/Attachment';

/** Compresión JPEG de las fotos: una factura se sigue leyendo bien y pesa mucho menos. */
const PHOTO_QUALITY = 0.6;

export class PermissionDeniedError extends Error {}

function fromImage(asset: ImagePicker.ImagePickerAsset, index: number): LocalFile {
  const mimeType = asset.mimeType ?? (asset.fileName ? guessMimeType(asset.fileName) : null) ?? 'image/jpeg';
  const stamp = new Date().toISOString().slice(0, 10);
  return {
    uri: asset.uri,
    name: asset.fileName ?? `foto-${stamp}-${index + 1}.jpg`,
    mimeType,
    size: asset.fileSize ?? null,
  };
}

export async function takePhoto(): Promise<LocalFile[]> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new PermissionDeniedError('Sin permiso para usar la cámara. Habilitalo en los ajustes del celular.');
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: PHOTO_QUALITY });
  return result.canceled ? [] : result.assets.map(fromImage);
}

export async function pickPhotos(): Promise<LocalFile[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: PHOTO_QUALITY,
    allowsMultipleSelection: true,
    selectionLimit: 5,
  });
  return result.canceled ? [] : result.assets.map(fromImage);
}

export async function pickDocuments(onlyPdf = false): Promise<LocalFile[]> {
  const result = await DocumentPicker.getDocumentAsync({
    type: onlyPdf ? ['application/pdf'] : ['application/pdf', 'image/*'],
    multiple: !onlyPdf,
    copyToCacheDirectory: true,
  });
  if (result.canceled) return [];
  return result.assets.map((a) => ({
    uri: a.uri,
    name: a.name,
    mimeType: a.mimeType ?? guessMimeType(a.name) ?? '',
    size: a.size ?? null,
  }));
}
