import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { VEHICLE } from '../config';
import { checkPlate, pingAI, PlateResult } from '../services/plateCheck';
import { colors, radius } from '../theme/colors';
import { Card } from './Card';
import { SectionLabel } from './SectionLabel';

// TEMPORARY test card: take a photo, see what the AI read and whether it says allow or deny.
// Remove it (and its line in telemetry.tsx) once the check is wired into "Mark completed".
export function PlateTestCard() {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<PlateResult | null>(null);
  const [info, setInfo] = useState('');

  const speed = async (name?: string) => {
    setRes(null);
    setBusy(true);
    const r = await pingAI(name);
    setBusy(false);
    setInfo(`Speed test (no photo): ${r.ok ? 'OK' : 'FAILED'} in ${(r.ms / 1000).toFixed(1)} s. ${r.note}`);
  };

  const run = async () => {
    setRes(null);
    setInfo('');
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setInfo('Camera permission was denied. Allow it in the phone settings.');
      return;
    }
    const shot = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
    const asset = shot.canceled ? null : shot.assets?.[0];
    if (!asset?.uri) return;

    setBusy(true);
    // shrink the photo first: a 1.4 MB photo took 60 s to upload; a small one should take a second or two
    const small = await ImageManipulator.manipulateAsync(asset.uri, [{ resize: { width: 1280 } }], {
      compress: 0.6,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    const b64 = small.base64 ?? '';
    const t0 = Date.now();
    const r = await checkPlate(b64, 'image/jpeg', VEHICLE.plate);
    setBusy(false);
    setRes(r);
    setInfo(`Photo sent ${Math.round((b64.length * 0.75) / 1024)} KB · took ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  };

  return (
    <Card>
      <SectionLabel text="Plate AI test (temporary)" />
      <Text style={styles.line}>Expected plate: {VEHICLE.plate}</Text>
      <Pressable style={({ pressed }) => [styles.btn, pressed && { opacity: 0.8 }, busy && { opacity: 0.5 }]} onPress={run} disabled={busy}>
        {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.btnText}>Take photo and check</Text>}
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        <Pressable style={[styles.btn2, busy && { opacity: 0.5 }]} onPress={() => speed()} disabled={busy}>
          <Text style={styles.btn2Text}>Speed test (lite)</Text>
        </Pressable>
        <Pressable style={[styles.btn2, busy && { opacity: 0.5 }]} onPress={() => speed('gemini-3.5-flash')} disabled={busy}>
          <Text style={styles.btn2Text}>Speed test (flash)</Text>
        </Pressable>
      </View>
      {res && (
        <View style={{ gap: 4 }}>
          <Text style={[styles.verdict, { color: res.allow ? colors.success : colors.warning }]}>{res.allow ? 'ALLOW' : 'DENY'}</Text>
          <Text style={styles.line}>{res.reason}</Text>
          <Text style={styles.line}>AI read: {res.plate ?? 'nothing'}</Text>
          {res.error ? <Text style={styles.err}>{res.error}</Text> : null}
        </View>
      )}
      {info ? <Text style={styles.small}>{info}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  line: { color: colors.text, fontSize: 14 },
  btn: { marginTop: 10, alignItems: 'center', justifyContent: 'center', paddingVertical: 13, borderRadius: radius.md, backgroundColor: colors.primary },
  btnText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  btn2: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  btn2Text: { color: colors.text, fontSize: 12, fontWeight: '600' },
  verdict: { fontSize: 22, fontWeight: '800', marginTop: 10 },
  err: { color: colors.warning, fontSize: 12 },
  small: { color: colors.textSecondary, fontSize: 12, marginTop: 8 },
});
