import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { PAYMENT_METHOD_TYPE_LABEL, type PaymentMethodType } from '../../domain/entities/PaymentMethod';
import { Icon, PAYMENT_METHOD_ICONS, type IconName } from '../components/Icon';
import { Button, Card, Chip, ChipGroup, Field, ScreenHeader, SectionHeader, SegmentedControl, TextField } from '../components/ui';
import { useCatalog } from '../hooks/useExpenses';
import { useContainer, useHousehold, useSession } from '../providers/AppProviders';
import type { ThemePreference } from '../theme/ThemeProvider';
import { CategoriesSettings } from './settings/CategoriesSettings';
import { RemindersSettings } from './settings/RemindersSettings';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  codeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: c.surfaceMuted,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    marginTop: spacing.md,
  },
  code: { fontSize: 22, fontWeight: '800', letterSpacing: 4, color: c.textPrimary, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 13, color: c.textSecondary, lineHeight: 19 },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md, gap: spacing.md },
  itemIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontSize: 15, color: c.textPrimary, fontWeight: '600' },
  itemMeta: { fontSize: 12, color: c.textTertiary, marginTop: 2 },
  divider: { height: 1, backgroundColor: c.border, marginLeft: 52 },
  badge: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
}));

const NEW_METHOD_TYPES: PaymentMethodType[] = ['credit_card', 'debit', 'cash', 'bank_transfer', 'digital_wallet'];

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

export function SettingsScreen() {
  const s = useStyles();
  const { colors, preference, setPreference } = useTheme();
  const { repositories, adapters, mode } = useContainer();
  const household = useHousehold();
  const { user } = useSession();
  const catalog = useCatalog();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [type, setType] = useState<PaymentMethodType>('credit_card');
  const [dueDay, setDueDay] = useState('');
  const [methodError, setMethodError] = useState<string | null>(null);

  const addMethod = async () => {
    const day = dueDay.trim() ? Number(dueDay) : null;
    if (day !== null && (!Number.isInteger(day) || day < 1 || day > 31)) {
      setMethodError('El día de vencimiento tiene que ser un número entre 1 y 31.');
      return;
    }
    setMethodError(null);
    try {
      await repositories.paymentMethods.create({
        householdId: household.id,
        name: name.trim(),
        type,
        issuer: null,
        lastFour: null,
        closingDay: null,
        dueDay: type === 'credit_card' ? day : null,
      });
      setName('');
      setDueDay('');
      await queryClient.invalidateQueries({ queryKey: ['catalog', household.id] });
    } catch (e) {
      const msg = (e as Error).message ?? '';
      setMethodError(/duplicate|unique/i.test(msg) ? 'Ya existe un medio de pago con ese nombre.' : 'No se pudo guardar. Probá de nuevo.');
    }
  };

  const methods = catalog.data?.paymentMethods ?? [];
  const sources = adapters.list();

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <View style={{ marginHorizontal: -spacing.lg }}>
        <ScreenHeader eyebrow={mode === 'demo' ? 'Modo demo' : user?.email ?? 'Cuenta'} title="Ajustes" />
      </View>

      <Card>
        <SectionHeader title="Apariencia" subtitle="Elegí cómo se ve la app" />
        <SegmentedControl value={preference} onChange={setPreference} options={THEME_OPTIONS} />
      </Card>

      <RemindersSettings />

      <Card>
        <SectionHeader title={household.name} subtitle="Hogar compartido" />
        <Text style={s.hint}>Compartí este código para que otra persona del hogar se una y vea los mismos gastos en tiempo real.</Text>
        <View style={s.codeBox}>
          <Text style={s.code} selectable>
            {household.inviteCode}
          </Text>
          <Icon name="users" size={20} color={colors.textSecondary} />
        </View>
      </Card>

      <Card>
        <SectionHeader title="Medios de pago" subtitle={`${methods.length} configurados`} />
        {methods.map((m, i) => (
          <View key={m.id}>
            {i > 0 ? <View style={s.divider} /> : null}
            <View style={s.item}>
              <View style={s.itemIcon}>
                <Icon name={PAYMENT_METHOD_ICONS[m.type]} size={18} color={colors.textSecondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle}>{m.name}</Text>
                {m.name !== PAYMENT_METHOD_TYPE_LABEL[m.type] ? (
                  <Text style={s.itemMeta}>
                    {PAYMENT_METHOD_TYPE_LABEL[m.type]}
                    {m.dueDay ? ` · vence el día ${m.dueDay}` : ''}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>
        ))}
        <View style={{ marginTop: spacing.lg }}>
          <Field label="Agregar medio de pago">
            <TextField value={name} onChangeText={setName} placeholder="Ej.: Tarjeta Naranja, Visa Galicia" />
          </Field>
          <ChipGroup scroll>
            {NEW_METHOD_TYPES.map((t) => (
              <Chip key={t} label={PAYMENT_METHOD_TYPE_LABEL[t]} icon={PAYMENT_METHOD_ICONS[t]} selected={type === t} onPress={() => setType(t)} />
            ))}
          </ChipGroup>
          {type === 'credit_card' ? (
            <View style={{ marginTop: spacing.lg }}>
              <Field label="Día de vencimiento del resumen (opcional)">
                <TextField
                  icon="calendar"
                  value={dueDay}
                  onChangeText={(v) => setDueDay(v.replace(/\D/g, '').slice(0, 2))}
                  placeholder="Ej.: 10"
                  keyboardType="number-pad"
                  maxLength={2}
                />
              </Field>
              <Text style={[s.hint, { marginTop: -spacing.md }]}>
                Al cargar un gasto con esta tarjeta te proponemos esa fecha de vencimiento; la podés cambiar cada mes.
              </Text>
            </View>
          ) : null}
          {methodError ? <Text style={[s.hint, { color: colors.increase, marginTop: spacing.md }]}>{methodError}</Text> : null}
          <Button label="Agregar" icon="plus" variant="secondary" onPress={addMethod} disabled={!name.trim()} style={{ marginTop: spacing.lg }} />
        </View>
      </Card>

      <CategoriesSettings />

      <Card>
        <SectionHeader title="Orígenes de datos" subtitle="Conectores de ingesta de gastos" />
        {sources.map((a, i) => {
          const available = a.id === 'manual' || a.id === 'recurring';
          return (
            <View key={a.id}>
              {i > 0 ? <View style={s.divider} /> : null}
              <View style={s.item}>
                <View style={s.itemIcon}>
                  <Icon name={ADAPTER_ICONS[a.id] ?? 'box'} size={18} color={available ? colors.accent : colors.textTertiary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.itemTitle}>{a.displayName}</Text>
                  <Text style={s.itemMeta} numberOfLines={1}>
                    {a.mode === 'automated' ? 'Automático' : 'Manual'}
                    {a.providers?.length ? ` · ${a.providers.join(', ')}` : ''}
                  </Text>
                </View>
                <View style={[s.badge, { backgroundColor: available ? colors.paidBg : colors.surfaceMuted }]}>
                  <Text style={[s.badgeText, { color: available ? colors.paid : colors.textTertiary }]}>
                    {available ? 'ACTIVO' : 'PRONTO'}
                  </Text>
                </View>
              </View>
            </View>
          );
        })}
      </Card>

      {mode === 'supabase' ? (
        <Button label="Cerrar sesión" icon="log-out" variant="danger" onPress={() => repositories.auth.signOut()} />
      ) : null}
    </ScrollView>
  );
}
