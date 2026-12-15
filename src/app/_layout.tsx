import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { registerBackgroundRefresh } from '../notify/background';
import { StatusBar } from 'expo-status-bar';
import { colors } from '../ui/theme';

export default function RootLayout() {
  useEffect(() => {
    registerBackgroundRefresh().catch((e) => console.warn('background registration failed', e));
  }, []);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Tänään' }} />
        <Stack.Screen name="capture" options={{ title: 'Kuvaa ruoka', presentation: 'modal' }} />
        <Stack.Screen name="history" options={{ title: 'Historia' }} />
        <Stack.Screen name="settings" options={{ title: 'Asetukset' }} />
        <Stack.Screen name="calendar" options={{ title: 'Kalenteri' }} />
      </Stack>
    </>
  );
}
