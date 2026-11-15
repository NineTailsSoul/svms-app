import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AlertModal } from '../src/components/AlertModal';
import { preloadCarModel } from '../src/components/CarModelView';
import { AppProvider } from '../src/store/AppContext';
import { colors } from '../src/theme/colors';

export default function RootLayout() {
  // start reading the 3D car model + scripts in the background as soon as the app opens
  useEffect(() => {
    preloadCarModel().catch(() => {});
  }, []);

  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
        <AlertModal />
      </AppProvider>
    </SafeAreaProvider>
  );
}
