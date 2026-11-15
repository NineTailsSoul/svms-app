import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAI, getGenerativeModel, GoogleAIBackend, Schema, ThinkingLevel } from 'firebase/ai';
import { firebaseConfig } from '../config/firebase.config';

// The AI model that reads the photo. The "lite" one answered in 2 s in your speed test; the normal one took 10 s.
// If reads are wrong, try 'gemini-3.5-flash' instead.
const PLATE_MODEL = 'gemini-3.5-flash-lite';
// Reading a plate needs no deep reasoning; less "thinking" = much faster. If the card shows an error about
// thinking, change MINIMAL to LOW.
const THINKING = ThinkingLevel.MINIMAL;

export type PlateResult = { allow: boolean; reason: string; plate: string | null; error?: string };

// "DL 01 AB-1234" -> "DL01AB1234". O/0 and I/1 count as the same letter because readers mix them up.
const canon = (s: unknown) =>
  String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/I/g, '1');

const PROMPT =
  'You check photos for a traffic-police app. Decide whether the photo clearly shows a vehicle number plate ' +
  '(registration plate) and read it. is_number_plate is true ONLY if a number plate is clearly visible. ' +
  'For any other photo (people, rooms, screens, random objects, or a plate too blurry to read) it is false. ' +
  'plate_text is the characters printed on the plate, exactly as shown, or null if there is no readable plate. ' +
  'Do not guess characters you cannot see.';

const _models: Record<string, ReturnType<typeof getGenerativeModel>> = {};
function model(name: string = PLATE_MODEL) {
  if (!_models[name]) {
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    _models[name] = getGenerativeModel(ai, {
      model: name,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: Schema.object({
          properties: {
            is_number_plate: Schema.boolean(),
            plate_text: Schema.string({ nullable: true }),
          },
        }),
        temperature: 0,
        thinkingConfig: { thinkingLevel: THINKING },
      },
    }, { timeout: 30000 }); // give up after 30 s instead of the 3-minute default
  }
  return _models[name];
}

// The AI only READS the photo. This code decides allow / deny.
export async function checkPlate(base64: string, mimeType: string, expectedPlate: string): Promise<PlateResult> {
  try {
    const t0 = Date.now();
    const result = await model().generateContent([PROMPT, { type: 'inlineData', inlineData: { data: base64, mimeType } }]);
    const ai = JSON.parse(result.response.text()) as { is_number_plate?: boolean; plate_text?: string | null };
    console.log('[plate] AI call took', Date.now() - t0, 'ms | usage', JSON.stringify(result.response.usageMetadata));
    console.log('[plate] AI saw', JSON.stringify(ai), '| expected', expectedPlate);

    if (!ai.is_number_plate) return { allow: false, reason: 'No number plate found in the photo', plate: null };
    const read = canon(ai.plate_text);
    if (!read) return { allow: false, reason: 'Plate found but not readable. Retake the photo closer', plate: null };
    if (read !== canon(expectedPlate)) return { allow: false, reason: 'Plate does not match this vehicle', plate: ai.plate_text ?? null };
    return { allow: true, reason: 'Plate matches', plate: ai.plate_text ?? null };
  } catch (e: any) {
    console.warn('[plate] check failed', e);
    return { allow: false, reason: 'Could not check the photo', plate: null, error: String(e?.message ?? e) };
  }
}
