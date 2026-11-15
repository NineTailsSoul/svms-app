import * as ImageManipulator from 'expo-image-manipulator';
import { checkPlate, PlateResult } from './plateCheck';

// Shrinks the photo and asks the AI to read the plate; compares it with expectedPlate.
export async function checkPhoto(uri: string, expectedPlate: string): Promise<PlateResult> {
  try {
    // a small photo uploads in about a second; a full-size one took a minute
    const small = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1280 } }], {
      compress: 0.6,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    return await checkPlate(small.base64 ?? '', 'image/jpeg', expectedPlate);
  } catch (e: any) {
    console.warn('[plate] photo processing failed', e);
    return { allow: false, reason: 'Could not process the photo', plate: null, error: String(e?.message ?? e) };
  }
}
