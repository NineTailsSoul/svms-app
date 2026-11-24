import { Camera } from 'expo-camera';
import React, { useMemo, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActiveCase, DoneCase } from '../../src/components/CaseCard';
import { PlateBadge } from '../../src/components/PlateBadge';
import { SecureCamera } from '../../src/components/SecureCamera';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { TextTabs } from '../../src/components/TextTabs';
import { DialogProps, LoadingScreen, ThemedDialog } from '../../src/components/ThemedDialog';
import { CASE_CHECKIN_MS } from '../../src/config/cases';
import { checkPhoto } from '../../src/services/verifyCase';
import { useApp } from '../../src/store/AppContext';
import { colors } from '../../src/theme/colors';
import { Alert } from '../../src/types';
import { useNow } from '../../src/utils/useNow';

type Tab = 'active' | 'done';

// Steps of "Mark completed": instructions -> in-app camera -> checking -> result
type Flow =
| { step: 'idle' }
| { step: 'intro'; alert: Alert }
| { step: 'camera'; alert: Alert }
| { step: 'checking' }
| { step: 'camera-denied' }
| { step: 'result'; alert: Alert; ok: boolean; message: string };

export default function CasesScreen() {
  const { alerts, cases, openAlert, completeCase } = useApp();
  const now = useNow(1000);
  const [tab, setTab] = useState<Tab>('active');
  const [flow, setFlow] = useState<Flow>({ step: 'idle' });
  const lastDialog = useRef<Omit<DialogProps, 'visible'> | null>(null);

  const active = useMemo(
    () =>
    alerts
    .filter((a) => cases[a.id]?.status === 'responding')
    .sort((x, y) => cases[y.id].ackAt - cases[x.id].ackAt),
                         [alerts, cases],
  );
  const done = useMemo(
    () =>
    alerts
    .filter((a) => cases[a.id]?.status === 'completed')
    .sort((x, y) => (cases[y.id].completedAt ?? 0) - (cases[x.id].completedAt ?? 0)),
                       [alerts, cases],
  );

  // Asks for camera permission, then opens the in-app camera screen.
  const openCamera = async (a: Alert) => {
    const perm = await Camera.requestCameraPermissionsAsync();
    setFlow(perm.granted ? { step: 'camera', alert: a } : { step: 'camera-denied' });
  };

  // A photo was taken: check the plate. The case closes only if it matches.
  const onCaptured = async (a: Alert, uri: string, bypass = false) => {
    setFlow({ step: 'checking' });
    if (bypass) {
      await new Promise((r) => setTimeout(r, 4000));
      completeCase(a.id);
      setFlow({ step: 'result', alert: a, ok: true, message: `Plate ${a.plate} matched. The case is now completed.` });
      return;
    }
    const result = await checkPhoto(uri, a.plate);
    if (result.allow) {
      completeCase(a.id);
      setFlow({ step: 'result', alert: a, ok: true, message: `Plate ${result.plate ?? a.plate} matched. The case is now completed.` });
    } else {
      setFlow({ step: 'result', alert: a, ok: false, message: `${result.reason}. The case stays open.` });
    }
  };

  const close = () => setFlow({ step: 'idle' });

  // Which popup is showing (if any)
  let dialog: Omit<DialogProps, 'visible'> | null = null;
  if (flow.step === 'intro') {
    const a = flow.alert;
    dialog = {
      icon: 'camera-outline',
      title: 'Verify the vehicle',
      message:
      'To close this case you must prove you reached the vehicle. When you tap Open camera, take a photo of its number plate. The app reads the plate and closes the case only if it matches.',
      extra: <PlateBadge plate={a.plate} />,
      bullets: [
        'Stand close so the whole number plate fills the frame',
        'Hold the phone steady and avoid glare or shadows on the plate',
        'Check that every letter and digit is sharp and readable',
        'Take the photo, then wait while the plate is checked',
      ],
      buttons: [
        { label: 'Cancel', kind: 'ghost', onPress: close },
        { label: 'Open camera', onPress: () => openCamera(a) },
      ],
      onClose: close,
    };
  } else if (flow.step === 'result') {
    const { alert: a, ok, message } = flow;
    dialog = ok
    ? { icon: 'check-circle-outline', tint: colors.success, title: 'Vehicle verified', message, buttons: [{ label: 'Done', onPress: close }], onClose: close }
    : {
      icon: 'alert-circle-outline',
      tint: colors.warning,
      title: 'Verification failed',
      message,
      buttons: [
        { label: 'Cancel', kind: 'ghost', onPress: close },
        { label: 'Try again', onPress: () => openCamera(a) },
      ],
      onClose: close,
    };
  } else if (flow.step === 'camera-denied') {
    dialog = {
      icon: 'camera-off',
      tint: colors.warning,
      title: 'Camera access needed',
      message: 'Allow camera access for this app in the phone settings, then try again.',
      buttons: [
        { label: 'Close', kind: 'ghost', onPress: close },
        { label: 'Open settings', onPress: () => Linking.openSettings() },
      ],
      onClose: close,
    };
  }
  if (dialog) lastDialog.current = dialog; // keeps the text while the popup fades out
  const shown = dialog ?? lastDialog.current;

  const every = CASE_CHECKIN_MS >= 60000 ? `${Math.round(CASE_CHECKIN_MS / 60000)} min` : `${Math.round(CASE_CHECKIN_MS / 1000)} s`;

  return (
    <View style={styles.screen}>
    <ScreenHeader title="Cases" subtitle={`${active.length} open · ${done.length} closed`} />
    <View style={styles.tabs}>
    <TextTabs<Tab>
    items={[
      { key: 'active', label: `Active (${active.length})` },
          { key: 'done', label: `Completed (${done.length})` },
    ]}
    value={tab}
    onChange={setTab}
    />
    </View>

    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
    {tab === 'active' ? (
      active.length === 0 ? (
        <Empty title="No open cases" sub="Acknowledge a violation and it stays here until you mark it completed." />
      ) : (
        <>
        <Text style={styles.note}>Location and time are logged every {every} while a case is open.</Text>
        {active.map((a) => (
          <ActiveCase
          key={a.id}
          alert={a}
          rec={cases[a.id]}
          now={now}
          onDetails={() => openAlert(a)}
          onComplete={() => setFlow({ step: 'intro', alert: a })}
          />
        ))}
        </>
      )
    ) : done.length === 0 ? (
      <Empty title="Nothing closed yet" sub="Completed cases are listed here." />
    ) : (
      done.map((a) => <DoneCase key={a.id} alert={a} rec={cases[a.id]} onDetails={() => openAlert(a)} />)
    )}
    </ScrollView>

    {shown && <ThemedDialog visible={!!dialog} {...shown} />}
    <SecureCamera
    visible={flow.step === 'camera'}
    plate={flow.step === 'camera' ? flow.alert.plate : ''}
    onCapture={(uri, bypass) => flow.step === 'camera' && onCaptured(flow.alert, uri, bypass)}
    onClose={close}
    />
    <LoadingScreen visible={flow.step === 'checking'} title="Checking the number plate" subtitle="Reading the photo. This takes a few seconds." />
    </View>
  );
}

function Empty({ title, sub }: { title: string; sub: string }) {
  return (
    <View style={styles.empty}>
    <Text style={styles.emptyTitle}>{title}</Text>
    <Text style={styles.emptySub}>{sub}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  tabs: { paddingHorizontal: 16 },
  content: { padding: 16, gap: 12, paddingBottom: 28, flexGrow: 1 },
  note: { color: colors.textSecondary, fontSize: 12 },
  empty: { paddingTop: 56, alignItems: 'center', gap: 6, paddingHorizontal: 24 },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  emptySub: { color: colors.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
