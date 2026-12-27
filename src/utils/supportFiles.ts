import { Platform } from 'react-native';
import { Directory, File as FsFile, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { api } from '@/services/api';
import type { SupportUploadFile } from '@/services/endpoints';
import type { SupportFile } from '@/types';
import { mediaHeadersFor } from '@/utils/mediaHeaders';
import { absoluteUrl } from '@/utils/url';

/** Server limits from `support_files.py`. */
export const SUPPORT_MAX_FILES = 3;
export const SUPPORT_MAX_FILE_SIZE = 8 * 1024 * 1024;
export const SUPPORT_MAX_TOTAL_SIZE = 10 * 1024 * 1024;

/** Extensions the support backend accepts (`support_files.TYPES`). */
export const SUPPORT_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'zip', 'txt', 'log'];

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  zip: 'application/zip',
  txt: 'text/plain',
  log: 'text/plain',
};

/** MIME filters for the system document picker on native. */
export const SUPPORT_PICKER_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
  // Some Android file managers report .log/.zip as a generic binary stream.
  'application/octet-stream',
  'text/plain',
  'text/*',
];

const IMAGE_EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

/** On web `<input accept>` filters by extension, which covers `.log` too. */
export const SUPPORT_PICKER_ACCEPT = SUPPORT_EXTENSIONS.map((ext) => `.${ext}`);

export interface SupportPickedFile {
  /** Local key for lists and removals. */
  key: string;
  uri: string;
  name: string;
  type: string;
  /** Null when the picker could not report a size. */
  size: number | null;
  /** Web: the real File for multipart; undefined on native. */
  file?: Blob;
}

export const fileExt = (name: string): string => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

export const mimeForName = (name: string): string | undefined => MIME_BY_EXT[fileExt(name)];

/** Native picks sometimes omit `mimeType`; fall back to the extension. */
export const mimeForAsset = (name: string, mimeType?: string | null): string =>
  mimeType || mimeForName(name) || 'application/octet-stream';

export const isImageMime = (mime?: string | null): boolean => Boolean(mime?.startsWith('image/'));

export function makePickedFile(input: {
  uri: string;
  name: string;
  type: string;
  size: number | null;
  file?: Blob;
}): SupportPickedFile {
  return {
    ...input,
    key: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
  };
}

/** Size of a local native file when the picker did not report one. */
export async function nativeFileSize(uri: string): Promise<number | null> {
  if (Platform.OS === 'web') return null;
  try {
    const file = new FsFile(uri);
    return file.exists ? file.size : null;
  } catch {
    return null;
  }
}

/** Fills in the size for native assets that arrive without `fileSize`/`size`. */
export async function withResolvedSize(item: SupportPickedFile): Promise<SupportPickedFile> {
  if (item.size != null) return item;
  return { ...item, size: await nativeFileSize(item.uri) };
}

export function pickedFromImage(asset: ImagePicker.ImagePickerAsset, index: number): SupportPickedFile {
  const mime = asset.mimeType ?? '';
  const rawName = asset.fileName ?? '';
  const rawExt = fileExt(rawName);
  const canonical = IMAGE_EXT_BY_MIME[mime];
  let name = rawName;
  if (canonical) {
    // iOS can re-encode a HEIC asset as JPEG while keeping the original file
    // name; the backend checks the extension, so line it up with the mime.
    const compatible = rawExt === canonical || (canonical === 'jpg' && rawExt === 'jpeg');
    if (!compatible) {
      const base = rawName ? rawName.replace(/\.[^./\\]+$/, '') : `photo-${Date.now()}-${index}`;
      name = `${base}.${canonical}`;
    }
  } else if (!name) {
    const ext = rawExt || (mime.startsWith('image/') ? mime.slice('image/'.length) : 'jpg');
    name = `photo-${Date.now()}-${index}.${ext}`;
  }
  return makePickedFile({
    uri: asset.uri,
    name,
    type: mimeForAsset(name, asset.mimeType),
    size: asset.fileSize ?? asset.file?.size ?? null,
    file: Platform.OS === 'web' ? asset.file : undefined,
  });
}

export function pickedFromDocument(asset: {
  uri: string;
  name: string;
  size?: number;
  mimeType?: string;
  file?: Blob;
}): SupportPickedFile {
  return makePickedFile({
    uri: asset.uri,
    name: asset.name,
    type: mimeForAsset(asset.name, asset.mimeType),
    size: asset.size ?? asset.file?.size ?? null,
    file: Platform.OS === 'web' ? asset.file : undefined,
  });
}

/**
 * Mirrors `support_files.prepare` checks so the user sees the limit before
 * the request leaves the device. Existing files count towards both limits.
 */
export function validatePickedFiles(
  existing: SupportPickedFile[],
  incoming: SupportPickedFile[],
): { accepted: SupportPickedFile[]; error: string | null } {
  const accepted: SupportPickedFile[] = [];
  let count = existing.length;
  let total = existing.reduce((sum, item) => sum + (item.size ?? 0), 0);

  for (const item of incoming) {
    if (count >= SUPPORT_MAX_FILES) {
      return {
        accepted,
        error: `В сообщение можно добавить до ${SUPPORT_MAX_FILES} файлов`,
      };
    }
    if (!SUPPORT_EXTENSIONS.includes(fileExt(item.name))) {
      return {
        accepted,
        error: `«${item.name}»: такой тип файла не принимаем. Подойдут картинки, PDF, txt, log и zip.`,
      };
    }
    if (item.size != null && item.size <= 0) {
      return { accepted, error: `«${item.name}»: файл пустой` };
    }
    if (item.size != null && item.size > SUPPORT_MAX_FILE_SIZE) {
      return { accepted, error: `«${item.name}»: файл больше 8 МБ` };
    }
    if (item.size != null && total + item.size > SUPPORT_MAX_TOTAL_SIZE) {
      return { accepted, error: 'Файлы вместе больше 10 МБ' };
    }
    accepted.push(item);
    count += 1;
    total += item.size ?? 0;
  }

  return { accepted, error: null };
}

/** Turns local picks into the multipart entries `postSupportMessage` expects. */
export async function toUploadFiles(files: SupportPickedFile[]): Promise<SupportUploadFile[]> {
  return Promise.all(
    files.map(async (item) => {
      let file = item.file;
      if (Platform.OS === 'web') {
        if (!file && item.uri.startsWith('blob:')) {
          try {
            file = await (await fetch(item.uri)).blob();
          } catch {
            /* the FormData fallback below will surface the failure */
          }
        }
        // Browser FormData sends plain Blobs as "blob" without an extension;
        // wrap them in a named File so the backend sees the real filename.
        if (file && typeof File === 'function' && !(file instanceof File)) {
          file = new File([file], item.name, { type: item.type });
        }
      }
      return { uri: item.uri, name: item.name, type: item.type, file };
    }),
  );
}

export const supportFileUrl = (ticketId: number, fileId: number): string =>
  absoluteUrl(`/api/support/chats/${ticketId}/files/${fileId}`) ?? '';

/**
 * Downloads an authorized attachment. Web saves it through a blob URL; native
 * downloads with the session cookie, caches it and opens the share sheet.
 */
export async function downloadSupportFile(ticketId: number, file: SupportFile): Promise<void> {
  const path = `/api/support/chats/${ticketId}/files/${file.id}`;

  if (Platform.OS === 'web') {
    const res = await api.get<Blob>(path, { responseType: 'blob' });
    const blob = res.data instanceof Blob ? res.data : new Blob([res.data as unknown as BlobPart]);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name || `file-${file.id}`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }

  const url = supportFileUrl(ticketId, file.id);
  if (!url) throw new Error('Не удалось определить адрес сервера');
  const headers = await mediaHeadersFor(url);
  const dir = new Directory(Paths.cache, 'support-files');
  if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
  const safeName = (file.name || `file-${file.id}`).replace(/[\\/:*?"<>|]+/g, '_');
  const target = new FsFile(dir, `${file.id}-${safeName}`);
  const local = await FsFile.downloadFileAsync(url, target, { headers, idempotent: true });
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('На устройстве не нашлось способа открыть файл');
  }
  await Sharing.shareAsync(local.uri, { mimeType: file.mime, dialogTitle: file.name });
}
