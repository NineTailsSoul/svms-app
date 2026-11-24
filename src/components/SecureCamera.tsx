import { MaterialCommunityIcons } from '@expo/vector-icons';
import { CameraView } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ScreenOrientation from 'expo-screen-orientation';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '../theme/colors';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

function Chip({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.chip}>
    <MaterialCommunityIcons name={icon} size={14} color={colors.success} />
    <Text style={styles.chipText}>{text}</Text>
    </View>
  );
}

// Crops the photo to what was inside the scanner frame (plus a little padding) and shrinks it.
async function cropToFrame(
  uri: string,
  screenW: number,
  screenH: number,
  frame: { left: number; top: number; w: number; h: number },
): Promise<string> {
  // 1) re-save once so the photo's rotation is baked in and we know its true size
  const full = await ImageManipulator.manipulateAsync(uri, [], { format: ImageManipulator.SaveFormat.JPEG });
  const pw = full.width;
  const ph = full.height;

  // 2) the camera preview "covers" the screen: it is scaled up and the extra part is cut off
  const scale = Math.max(screenW / pw, screenH / ph);
  const offsetX = (pw * scale - screenW) / 2;
  const offsetY = (ph * scale - screenH) / 2;

  // 3) frame rectangle on screen -> rectangle on the real photo (+12% padding so edges are not cut)
  const padX = frame.w * 0.12;
  const padY = frame.h * 0.12;
  let x = (frame.left - padX + offsetX) / scale;
  let y = (frame.top - padY + offsetY) / scale;
  let w = (frame.w + padX * 2) / scale;
  let h = (frame.h + padY * 2) / scale;

  // 4) keep it inside the photo
  x = Math.max(0, Math.min(x, pw - 1));
  y = Math.max(0, Math.min(y, ph - 1));
  w = Math.max(1, Math.min(w, pw - x));
  h = Math.max(1, Math.min(h, ph - y));

  const actions: any[] = [
    { crop: { originX: Math.round(x), originY: Math.round(y), width: Math.round(w), height: Math.round(h) } },
  ];
  if (w > 1024) actions.push({ resize: { width: 1024 } });

  const out = await ImageManipulator.manipulateAsync(full.uri, actions, {
    compress: 0.9,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return out.uri;
}

function Inner({ plate, onCapture, onClose }: { plate: string; onCapture: (uri: string, bypass?: boolean) => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const cam = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [torch, setTorch] = useState(false);
  const [shot, setShot] = useState<string | null>(null); // photo waiting for "Use photo" / "Retake"
  const [bypass, setBypass] = useState(false);
  const scan = useRef(new Animated.Value(0)).current;

  // the scan line that sweeps up and down inside the frame
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scan, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
                        Animated.timing(scan, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [scan]);

  const frameW = width * 0.88;
  const frameH = frameW * 0.5;
  // exact screen position of the frame (no flex centring involved)
  const frameLeft = (width - frameW) / 2;
  const frameTop = (height - frameH) / 2;

  const shoot = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const pic = await cam.current?.takePictureAsync({ quality: 0.9 });
      if (pic?.uri) {
        let out = pic.uri;
        try {
          out = await cropToFrame(pic.uri, width, height, { left: frameLeft, top: frameTop, w: frameW, h: frameH });
        } catch (e) {
          console.warn('crop failed, using full photo', e);
        }
        setShot(out);
      }
    } catch (e) {
      console.warn('capture failed', e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
    <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} onCameraReady={() => setReady(true)} />

    <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
    <Pressable onPress={onClose} hitSlop={10} style={styles.roundBtn}>
    <MaterialCommunityIcons name="close" size={20} color={colors.white} />
    </Pressable>
    <View style={styles.badge}>
    <MaterialCommunityIcons name="shield-check-outline" size={16} color={colors.success} />
    <Text style={styles.badgeText}>SECURE CAPTURE</Text>
    </View>
    <Pressable onPress={() => setTorch((t) => !t)} hitSlop={10} style={[styles.roundBtn, torch && styles.roundBtnOn]}>
    <MaterialCommunityIcons name={torch ? 'flash' : 'flash-off'} size={20} color={torch ? colors.warning : colors.white} />
    </Pressable>
    </View>

    {/* the frame, placed at exact coordinates in the middle of the screen */}
    <View style={{ position: 'absolute', left: frameLeft, top: frameTop, width: frameW, height: frameH }} pointerEvents="none">
    <View style={[styles.corner, styles.tl]} />
    <View style={[styles.corner, styles.tr]} />
    <View style={[styles.corner, styles.bl]} />
    <View style={[styles.corner, styles.br]} />
    {/* scan line: moves up and down inside the frame */}
    <Animated.View style={[styles.scanLine, { top: scan.interpolate({ inputRange: [0, 1], outputRange: [3, frameH - 5] }) }]} />
    </View>
    <View style={{ position: 'absolute', left: 0, right: 0, top: frameTop + frameH + 16, alignItems: 'center', gap: 8 }} pointerEvents="none">
    <Text style={styles.hint}>Fit the whole number plate inside the frame</Text>
    <Text style={styles.target}>Vehicle {plate}</Text>
    </View>

    <View style={[styles.bottom, { paddingBottom: insets.bottom + 18 }]}>
    <View style={styles.chips}>
    <Chip icon="camera-iris" text="Live capture only" />
    <Chip icon="text-recognition" text="Checked automatically" />
    </View>
    <Pressable onPress={shoot} disabled={!ready || busy} style={({ pressed }) => [styles.shutterOuter, (!ready || busy) && { opacity: 0.5 }, pressed && { transform: [{ scale: 0.95 }] }]}>
    {busy ? <ActivityIndicator color={colors.bg} /> : <View style={styles.shutterInner} />}
    </Pressable>
    <Pressable
    onPress={() => setBypass((b) => !b)}
    hitSlop={12}
    style={[styles.cornerCheck, { bottom: insets.bottom + 42 }]}
    >
    <MaterialCommunityIcons
    name={bypass ? 'checkbox-marked' : 'checkbox-blank-outline'}
    size={20}
    color={bypass ? colors.success : 'rgba(255,255,255,0.35)'}
    />
    </Pressable>
    </View>

    {shot && (
      <View style={styles.review}>
      {/* this is the cropped photo: exactly what the AI will receive */}
      <Image source={{ uri: shot }} style={StyleSheet.absoluteFill} resizeMode="contain" />
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
      <View style={{ width: 40 }} />
      <View style={styles.badge}>
      <MaterialCommunityIcons name="shield-check-outline" size={16} color={colors.success} />
      <Text style={styles.badgeText}>REVIEW PHOTO</Text>
      </View>
      <View style={{ width: 40 }} />
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 18 }]}>
      <Text style={styles.reviewText}>Is the whole number plate sharp and readable?</Text>
      <View style={styles.reviewBtns}>
      <Pressable style={({ pressed }) => [styles.rbtn, styles.rbtnGhost, pressed && { opacity: 0.8 }]} onPress={() => setShot(null)}>
      <MaterialCommunityIcons name="refresh" size={18} color={colors.white} />
      <Text style={styles.rbtnText}>Retake</Text>
      </Pressable>
      <Pressable style={({ pressed }) => [styles.rbtn, styles.rbtnSolid, pressed && { opacity: 0.8 }]} onPress={() => onCapture(shot, bypass)}>
      <MaterialCommunityIcons name="check" size={18} color={colors.white} />
      <Text style={styles.rbtnText}>Use photo</Text>
      </Pressable>
      </View>
      </View>
      </View>
    )}
    </View>
  );
}

// In-app camera screen. Photos can only be taken live here (no gallery), then the plate is checked automatically.
export function SecureCamera({ visible, plate, onCapture, onClose }: { visible: boolean; plate: string; onCapture: (uri: string, bypass?: boolean) => void; onClose: () => void }) {

  // Dynamically unlock rotation when modal opens, lock to portrait when closed
  useEffect(() => {
    if (visible) {
      ScreenOrientation.unlockAsync();
    } else {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    }
    // Cleanup fallback if the component unmounts unexpectedly
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    };
  }, [visible]);

  return (
    <Modal
    visible={visible}
    animationType="fade"
    statusBarTranslucent
    onRequestClose={onClose}
    // This prop is strictly required for iOS Modals to allow rotation
    supportedOrientations={['portrait', 'landscape', 'landscape-left', 'landscape-right']}
    >
    {visible && <Inner plate={plate} onCapture={onCapture} onClose={onClose} />}
    </Modal>
  );
}

const CORNER = 30;
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 12, backgroundColor: 'rgba(0,0,0,0.4)' },
                                 roundBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
                                 review: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' },
                                 reviewText: { color: colors.white, fontSize: 14, fontWeight: '600', textAlign: 'center', paddingHorizontal: 16 },
                                 reviewBtns: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, alignSelf: 'stretch' },
                                 rbtn: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: radius.md },
                                 rbtnGhost: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)', backgroundColor: 'rgba(255,255,255,0.08)' },
                                 rbtnSolid: { backgroundColor: colors.primary },
                                 rbtnText: { color: colors.white, fontSize: 15, fontWeight: '700' },
                                 roundBtnOn: { backgroundColor: 'rgba(255,255,255,0.28)' },
                                 badge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.md, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: colors.border },
                                 badgeText: { color: colors.white, fontSize: 12, fontWeight: '700', letterSpacing: 1.4 },
                                 corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: colors.white },
                                 tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 10 },
                                 tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 10 },
                                 bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 10 },
                                 br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 10 },
                                 scanLine: { position: 'absolute', top: 0, left: 10, right: 10, height: 2, borderRadius: 1, backgroundColor: colors.success, opacity: 0.9 },
                                 hint: { color: colors.white, fontSize: 14, fontWeight: '600', textAlign: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.md, backgroundColor: 'rgba(0,0,0,0.5)', overflow: 'hidden' },
                                 target: { color: 'rgba(255,255,255,0.75)', fontSize: 12, letterSpacing: 0.6 },
                                 bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center', gap: 16, paddingTop: 16, backgroundColor: 'rgba(0,0,0,0.5)' },
                                 chips: { flexDirection: 'row', gap: 8 },
                                 chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
                                 chipText: { color: colors.white, fontSize: 11, fontWeight: '600' },
                                 shutterOuter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: colors.white, alignItems: 'center', justifyContent: 'center' },
                                 shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.white },
                                 cornerCheck: { position: 'absolute', right: 20, padding: 6 },
});
