import * as Updates from 'expo-updates';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { Icon } from './Icon';

/** No volver a consultar más seguido que esto al volver a primer plano. */
const MIN_CHECK_INTERVAL_MS = 15 * 60 * 1000;

/** Sólo en la app instalada (APK/IPA) con EAS Update configurado; nunca en Expo Go, web ni desarrollo. */
const updatesAvailable = Platform.OS !== 'web' && !__DEV__ && Updates.isEnabled;

const useStyles = makeStyles((c) => ({
  wrap: { position: 'absolute', left: spacing.lg, right: spacing.lg, zIndex: 50 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: c.accentStrong,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  title: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  hint: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 2 },
  action: { backgroundColor: '#FFFFFF', borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  actionText: { color: c.accentStrong, fontWeight: '800', fontSize: 14 },
  close: { padding: 4 },
}));

/**
 * Busca actualizaciones (EAS Update) al abrir la app y al volver a primer
 * plano; cuando hay una descargada, ofrece aplicarla con un toque.
 * Sin esto, la actualización recién se aplicaría al reabrir la app desde cero.
 */
export function UpdateBanner() {
  if (!updatesAvailable) return null;
  return <UpdateBannerInner />;
}

function UpdateBannerInner() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { isUpdatePending } = Updates.useUpdates();
  const [dismissed, setDismissed] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const lastCheck = useRef(0);

  useEffect(() => {
    const check = async () => {
      if (Date.now() - lastCheck.current < MIN_CHECK_INTERVAL_MS) return;
      lastCheck.current = Date.now();
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) await Updates.fetchUpdateAsync();
      } catch {
        // Sin conexión o servidor caído: se reintenta en la próxima apertura.
      }
    };
    void check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => sub.remove();
  }, []);

  if (!isUpdatePending || dismissed) return null;

  return (
    <View style={[s.wrap, { top: insets.top + spacing.sm }]} pointerEvents="box-none">
      <View style={s.card} accessibilityRole="alert">
        <Icon name="download-cloud" size={22} color="#FFFFFF" />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Hay una versión nueva</Text>
          <Text style={s.hint}>Se aplica en un segundo, sin perder datos.</Text>
        </View>
        <Pressable
          style={({ pressed }) => [s.action, { opacity: pressed || restarting ? 0.7 : 1 }]}
          disabled={restarting}
          onPress={() => {
            setRestarting(true);
            Updates.reloadAsync().catch(() => setRestarting(false));
          }}
          accessibilityRole="button"
          accessibilityLabel="Actualizar ahora"
        >
          <Text style={s.actionText}>{restarting ? '…' : 'Actualizar'}</Text>
        </Pressable>
        <Pressable onPress={() => setDismissed(true)} style={s.close} accessibilityRole="button" accessibilityLabel="Más tarde" hitSlop={8}>
          <Icon name="x" size={18} color={colors.textOnAccent} />
        </Pressable>
      </View>
    </View>
  );
}
