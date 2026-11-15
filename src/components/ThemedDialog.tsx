import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../theme/colors';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export type DialogButton = { label: string; kind?: 'solid' | 'ghost' | 'danger'; onPress: () => void };
export type DialogProps = {
  visible: boolean;
  icon: IconName;
  tint?: string; // colour of the icon
  title: string;
  message?: string;
  bullets?: string[];
  extra?: React.ReactNode; // anything else to show under the text (e.g. a plate badge)
  buttons: DialogButton[];
  onClose?: () => void; // Android back button / tap outside
};

// A popup styled like the alert sheet, used instead of the plain system dialog.
export function ThemedDialog({ visible, icon, tint = colors.primaryText, title, message, bullets, extra, buttons, onClose }: DialogProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={[styles.iconWrap, { borderColor: tint }]}>
              <MaterialCommunityIcons name={icon} size={24} color={tint} />
            </View>
            <Text style={styles.title}>{title}</Text>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
            {message ? <Text style={styles.message}>{message}</Text> : null}
            {extra}
            {bullets?.length ? (
              <View style={styles.bullets}>
                {bullets.map((b) => (
                  <View key={b} style={styles.bulletRow}>
                    <View style={styles.dot} />
                    <Text style={styles.bulletText}>{b}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.actions}>
            {buttons.map((b) => (
              <Pressable
                key={b.label}
                onPress={b.onPress}
                style={({ pressed }) => [styles.btn, b.kind === 'ghost' ? styles.btnGhost : b.kind === 'danger' ? styles.btnDanger : styles.btnSolid, pressed && { opacity: 0.8 }]}
              >
                <Text style={[styles.btnText, { color: b.kind === 'ghost' ? colors.text : colors.white }]}>{b.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

// Full-screen "please wait" page; cannot be dismissed while it is showing.
export function LoadingScreen({ visible, title, subtitle }: { visible: boolean; title: string; subtitle?: string }) {
  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primaryText} />
        <Text style={styles.loadingTitle}>{title}</Text>
        {subtitle ? <Text style={styles.loadingSub}>{subtitle}</Text> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: 16 },
  sheet: { width: '100%', maxWidth: 440, alignSelf: 'center', backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, padding: 18, maxHeight: '90%' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  iconWrap: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: colors.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  message: { color: colors.textSecondary, fontSize: 14, lineHeight: 21 },
  bullets: { gap: 10, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary, marginTop: 7 },
  bulletText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 21 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 13, borderRadius: radius.md },
  btnGhost: { borderWidth: 1, borderColor: colors.border },
  btnSolid: { backgroundColor: colors.primary },
  btnDanger: { backgroundColor: colors.danger },
  btnText: { fontSize: 15, fontWeight: '700' },
  loading: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 32 },
  loadingTitle: { color: colors.text, fontSize: 20, fontWeight: '700', marginTop: 6, textAlign: 'center' },
  loadingSub: { color: colors.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
