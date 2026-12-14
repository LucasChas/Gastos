import * as Updates from 'expo-updates';
import { useState } from 'react';
import { Platform, Text } from 'react-native';
import { Button, Card, SectionHeader } from '../../components/ui';
import { makeStyles, spacing } from '../../theme/theme';

/** Sólo en la app instalada (APK/IPA) con EAS Update configurado; nunca en Expo Go, web ni desarrollo. */
const updatesAvailable = Platform.OS !== 'web' && !__DEV__ && Updates.isEnabled;

type Status = 'idle' | 'checking' | 'downloading' | 'ready' | 'upToDate' | 'error';

const STATUS_TEXT: Record<Exclude<Status, 'idle'>, string> = {
  checking: 'Buscando…',
  downloading: 'Descargando la versión nueva…',
  ready: 'Versión nueva descargada. Tocá "Reiniciar y actualizar" para aplicarla.',
  upToDate: 'Ya tenés la última versión.',
  error: 'No se pudo buscar. Revisá la conexión y probá de nuevo.',
};

const useStyles = makeStyles((c) => ({
  info: { color: c.textSecondary, fontSize: 13, lineHeight: 19 },
  status: { color: c.textPrimary, fontSize: 14, marginTop: spacing.sm },
}));

const formatDate = (d: Date) =>
  d.toLocaleString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * Muestra qué versión está corriendo y permite buscar una actualización
 * (EAS Update) a mano, sin esperar al chequeo automático del UpdateBanner.
 * El runtime corto sirve para comparar con el de la actualización publicada:
 * si no coinciden, el APK instalado es viejo y hace falta instalar uno nuevo.
 */
export function AppVersionSettings() {
  if (!updatesAvailable) return null;
  return <AppVersionSettingsInner />;
}

function AppVersionSettingsInner() {
  const s = useStyles();
  const { isUpdatePending } = Updates.useUpdates();
  const [status, setStatus] = useState<Status>('idle');
  const [restarting, setRestarting] = useState(false);

  const ready = isUpdatePending || status === 'ready';
  const busy = status === 'checking' || status === 'downloading';

  const check = async () => {
    setStatus('checking');
    try {
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable) {
        setStatus('upToDate');
        return;
      }
      setStatus('downloading');
      await Updates.fetchUpdateAsync();
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  };

  const restart = () => {
    setRestarting(true);
    Updates.reloadAsync().catch(() => setRestarting(false));
  };

  const installed = Updates.isEmbeddedLaunch
    ? 'la que vino con el APK'
    : Updates.createdAt
      ? `actualización del ${formatDate(Updates.createdAt)}`
      : 'actualización descargada';

  return (
    <Card>
      <SectionHeader title="Versión de la app" subtitle="Buscá actualizaciones sin reinstalar" />
      <Text style={s.info}>
        {`Estás usando ${installed}.\nRuntime ${Updates.runtimeVersion?.slice(0, 7) ?? '—'} · canal ${Updates.channel ?? '—'}`}
      </Text>
      {ready || status !== 'idle' ? <Text style={s.status}>{STATUS_TEXT[ready ? 'ready' : (status as Exclude<Status, 'idle'>)]}</Text> : null}
      {ready ? (
        <Button label="Reiniciar y actualizar" icon="refresh-cw" loading={restarting} onPress={restart} style={{ marginTop: spacing.md }} />
      ) : (
        <Button label="Buscar actualizaciones" icon="download-cloud" variant="secondary" loading={busy} onPress={() => void check()} style={{ marginTop: spacing.md }} />
      )}
    </Card>
  );
}
