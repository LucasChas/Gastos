import { useRouter, type Href } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { type IconName } from '../components/Icon';
import { ListRow } from '../components/ListRow';
import { Button, Card, ScreenHeader, SectionHeader, SegmentedControl } from '../components/ui';
import { useCatalog } from '../hooks/useExpenses';
import { useMembers, useTemplates } from '../hooks/useManagement';
import { useContainer, useHousehold, useSession } from '../providers/AppProviders';
import type { ThemePreference } from '../theme/ThemeProvider';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { AppVersionSettings } from './settings/AppVersionSettings';
import { RemindersSettings } from './settings/RemindersSettings';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  badge: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
}));

const ADAPTER_ICONS: Record<string, IconName> = {
  manual: 'edit-3',
  recurring: 'repeat',
  scraping: 'globe',
  bank_api: 'link',
  pdf: 'file-text',
};

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: IconName }[] = [
  { value: 'system', label: 'Sistema', icon: 'smartphone' },
  { value: 'light', label: 'Claro', icon: 'sun' },
  { value: 'dark', label: 'Oscuro', icon: 'moon' },
];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function SettingsScreen() {
  const s = useStyles();
  const router = useRouter();
  const { colors, preference, setPreference } = useTheme();
  const { repositories, adapters, mode } = useContainer();
  const household = useHousehold();
  const { user } = useSession();
  const catalog = useCatalog();
  const templates = useTemplates();
  const members = useMembers();

  const ownCategories = (catalog.data?.categories ?? []).filter((c) => c.householdId !== null).length;
  const activeTemplates = (templates.data ?? []).filter((t) => t.isActive).length;
  const methods = catalog.data?.paymentMethods.length ?? 0;

  const menu: { icon: IconName; title: string; subtitle: string; href: Href }[] = [
    { icon: 'file-text', title: 'Importar PDF', subtitle: 'Factura de luz, agua, celular, internet o resumen de tarjeta', href: '/import' },
    { icon: 'target', title: 'Presupuestos', subtitle: 'Límite por categoría y del mes, con avisos al 80 % y 100 %', href: '/settings/budgets' },
    { icon: 'download', title: 'Exportar', subtitle: 'Excel o CSV de un mes, un año o un rango', href: '/settings/export' },
    { icon: 'repeat', title: 'Gastos fijos', subtitle: `${plural(activeTemplates, 'activo', 'activos')} · editar, pausar o dar de baja`, href: '/settings/recurring' },
    { icon: 'grid', title: 'Categorías', subtitle: ownCategories ? `${plural(ownCategories, 'propia', 'propias')} · editar y archivar` : 'Sumar subcategorías propias', href: '/settings/categories' },
    { icon: 'credit-card', title: 'Medios de pago', subtitle: `${plural(methods, 'activo', 'activos')} · vencimiento de tarjetas`, href: '/settings/payment-methods' },
    { icon: 'users', title: 'Hogar', subtitle: `${members.data ? plural(members.data.length, 'miembro', 'miembros') : household.name} · código y gastos eliminados`, href: '/settings/household' },
    { icon: 'user', title: 'Tu cuenta', subtitle: 'Nombre, contraseña y borrar cuenta', href: '/settings/account' },
  ];

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={{ marginHorizontal: -spacing.lg }}>
        <ScreenHeader eyebrow={mode === 'demo' ? 'Modo demo' : user?.email ?? 'Cuenta'} title="Ajustes" />
      </View>

      <Card>
        {menu.map((item, i) => (
          <ListRow key={item.title} divider={i > 0} icon={item.icon} iconColor={colors.accent} title={item.title} subtitle={item.subtitle} onPress={() => router.push(item.href)} />
        ))}
      </Card>

      <Card>
        <SectionHeader title="Apariencia" subtitle="Elegí cómo se ve la app" />
        <SegmentedControl value={preference} onChange={setPreference} options={THEME_OPTIONS} />
      </Card>

      <RemindersSettings />

      <Card>
        <SectionHeader title="Orígenes de datos" subtitle="Conectores de ingesta de gastos" />
        {adapters.list().map((a, i) => {
          const available = a.id === 'manual' || a.id === 'recurring';
          return (
            <ListRow
              key={a.id}
              divider={i > 0}
              icon={ADAPTER_ICONS[a.id] ?? 'box'}
              iconColor={available ? colors.accent : colors.textTertiary}
              title={a.displayName}
              subtitle={`${a.mode === 'automated' ? 'Automático' : 'Manual'}${a.providers?.length ? ` · ${a.providers.join(', ')}` : ''}`}
              right={
                <View style={[s.badge, { backgroundColor: available ? colors.paidBg : colors.surfaceMuted }]}>
                  <Text style={[s.badgeText, { color: available ? colors.paid : colors.textTertiary }]}>{available ? 'ACTIVO' : 'PRONTO'}</Text>
                </View>
              }
            />
          );
        })}
      </Card>

      <AppVersionSettings />

      {mode === 'supabase' ? (
        <Button label="Cerrar sesión" icon="log-out" variant="danger" onPress={() => repositories.auth.signOut()} />
      ) : null}
    </ScrollView>
  );
}
