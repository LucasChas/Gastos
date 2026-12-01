import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { PAYMENT_METHOD_TYPE_LABEL, type PaymentMethodType } from '../../domain/entities/PaymentMethod';
import { Button, Card, Chip, ChipGroup, Field, SectionHeader, TextField } from '../components/ui';
import { useCatalog } from '../hooks/useExpenses';
import { useContainer, useHousehold, useSession } from '../providers/AppProviders';
import { makeStyles, radius, spacing } from '../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  code: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 4,
    color: c.textPrimary,
    textAlign: 'center',
    padding: spacing.md,
    backgroundColor: c.surfaceMuted,
    borderRadius: radius.md,
    marginVertical: spacing.sm,
  },
  hint: { fontSize: 13, color: c.textSecondary },
  item: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: c.border, gap: spacing.md },
  itemTitle: { fontSize: 15, color: c.textPrimary, fontWeight: '600' },
  itemMeta: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
  badge: { fontSize: 11, color: c.textSecondary, fontWeight: '700', alignSelf: 'center' },
  badgeOn: { color: c.paid },
}));

const NEW_METHOD_TYPES: PaymentMethodType[] = ['credit_card', 'debit', 'cash', 'bank_transfer', 'digital_wallet'];

export function SettingsScreen() {
  const s = useStyles();
  const { repositories, adapters, mode } = useContainer();
  const household = useHousehold();
  const { user } = useSession();
  const catalog = useCatalog();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [type, setType] = useState<PaymentMethodType>('credit_card');

  const addMethod = async () => {
    try {
      await repositories.paymentMethods.create({
        householdId: household.id,
        name: name.trim(),
        type,
        issuer: null,
        lastFour: null,
        closingDay: null,
        dueDay: null,
      });
      setName('');
      await queryClient.invalidateQueries({ queryKey: ['catalog', household.id] });
    } catch (e) {
      Alert.alert('Error', (e as Error).message);
    }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Card>
        <SectionHeader title={household.name} subtitle={mode === 'demo' ? 'Modo demo (datos locales)' : user?.email ?? undefined} />
        <Text style={s.hint}>Compartí este código para que otra persona del hogar se una:</Text>
        <Text style={s.code} selectable>
          {household.inviteCode}
        </Text>
      </Card>

      <Card>
        <SectionHeader title="Medios de pago" />
        {(catalog.data?.paymentMethods ?? []).map((m) => (
          <View key={m.id} style={s.item}>
            <View>
              <Text style={s.itemTitle}>{m.name}</Text>
              <Text style={s.itemMeta}>{PAYMENT_METHOD_TYPE_LABEL[m.type]}</Text>
            </View>
          </View>
        ))}
        <View style={{ marginTop: spacing.lg }}>
          <Field label="Agregar medio de pago">
            <TextField value={name} onChangeText={setName} placeholder="Ej.: Tarjeta Naranja, Visa Galicia" />
          </Field>
          <ChipGroup scroll>
            {NEW_METHOD_TYPES.map((t) => (
              <Chip key={t} label={PAYMENT_METHOD_TYPE_LABEL[t]} selected={type === t} onPress={() => setType(t)} />
            ))}
          </ChipGroup>
          <Button label="Agregar" variant="secondary" onPress={addMethod} disabled={!name.trim()} style={{ marginTop: spacing.md }} />
        </View>
      </Card>

      <Card>
        <SectionHeader title="Orígenes de datos" subtitle="Conectores de ingesta (Patrón Adapter)" />
        {adapters.list().map((a) => {
          const available = a.id === 'manual' || a.id === 'recurring';
          return (
            <View key={a.id} style={s.item}>
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle}>{a.displayName}</Text>
                <Text style={s.itemMeta}>
                  {a.mode === 'automated' ? 'Automático' : 'Manual'}
                  {a.providers?.length ? ` · ${a.providers.join(', ')}` : ''}
                </Text>
              </View>
              <Text style={[s.badge, available && s.badgeOn]}>{available ? 'ACTIVO' : 'PRÓXIMAMENTE'}</Text>
            </View>
          );
        })}
      </Card>

      {mode === 'supabase' ? <Button label="Cerrar sesión" variant="danger" onPress={() => repositories.auth.signOut()} /> : null}
    </ScrollView>
  );
}
