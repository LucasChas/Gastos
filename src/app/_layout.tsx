import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LoadingView } from '../presentation/components/ui';
import { AppProviders, useSession } from '../presentation/providers/AppProviders';
import { useTheme } from '../presentation/theme/theme';

function RootNavigator() {
  const { status } = useSession();
  const { colors, isDark } = useTheme();

  if (status === 'loading') return <LoadingView />;

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.accent,
          headerTitleStyle: { color: colors.textPrimary },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={status === 'signedOut'}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={status === 'noHousehold'}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={status === 'ready'}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="expense/new" options={{ presentation: 'modal', title: 'Nuevo gasto' }} />
          <Stack.Screen name="expense/[id]" options={{ presentation: 'modal', title: 'Editar gasto' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <AppProviders>
      <RootNavigator />
    </AppProviders>
  );
}
