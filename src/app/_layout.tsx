import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import { LoadingView } from '../presentation/components/ui';
import { UpdateBanner } from '../presentation/components/UpdateBanner';
import { AppProviders, useSession } from '../presentation/providers/AppProviders';
import { RemindersProvider, ReminderSync } from '../presentation/providers/RemindersProvider';
import { useTheme } from '../presentation/theme/theme';

function RootNavigator() {
  const { status } = useSession();
  const { colors, isDark } = useTheme();

  // El tema de navegación sigue la preferencia elegida en Ajustes (no sólo el sistema).
  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.accent,
        background: colors.background,
        card: colors.surface,
        text: colors.textPrimary,
        border: colors.border,
      },
    };
  }, [isDark, colors]);

  if (status === 'loading') return <LoadingView />;

  return (
    <NavigationThemeProvider value={navTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {status === 'ready' ? <ReminderSync /> : null}
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerShadowVisible: false,
          headerTintColor: colors.accent,
          headerTitleStyle: { color: colors.textPrimary, fontWeight: '700' },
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
      {/* Después del Stack para quedar por encima de las pantallas. */}
      <UpdateBanner />
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AppProviders>
      {/* Fuera de AppProviders para no crear un ciclo de imports (RemindersProvider usa useContainer). */}
      <RemindersProvider>
        <RootNavigator />
      </RemindersProvider>
    </AppProviders>
  );
}
