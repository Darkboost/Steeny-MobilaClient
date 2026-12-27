import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

interface Options {
  aspect: [number, number];
  name: string;
  quality?: number;
}

/** Lets the user pick a picture and wraps it for upload; null when cancelled. */
export async function pickImageForm({ aspect, name, quality = 0.85 }: Options): Promise<FormData | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect,
    quality,
  });
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;

  const form = new FormData() as FormData & { append(name: string, value: unknown): void };
  // On web the picker exposes a real File; the {uri, name, type} object is
  // React Native-only and would upload the literal "[object Object]".
  form.append(
    'file',
    Platform.OS === 'web' && asset.file
      ? asset.file
      : { uri: asset.uri, name: asset.fileName ?? name, type: asset.mimeType ?? 'image/jpeg' },
  );
  return form;
}
