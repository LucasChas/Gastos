import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { suggestPaymentMethodId } from '../../application/use-cases/ManageExpense';
import type { Expense } from '../../domain/entities/Expense';
import { formatMoney } from '../format';
import { useCatalog, useExpenseMutations } from '../hooks/useExpenses';
import { usePaymentMethodMutations } from '../hooks/useManagement';
import { makeStyles, radius, spacing, typography } from '../theme/theme';
import { Button, Chip } from './ui';

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: radius.lg + 4,
    borderTopRightRadius: radius.lg + 4,
    paddingHorizontal: spacing.lg + 4,
    paddingTop: spacing.lg,
    gap: spacing.md,
    maxHeight: '80%',
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.border },
  title: { ...typography.heading, color: c.textPrimary },
  subtitle: { fontSize: 14, color: c.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
}));

const NONE = '__none__';

/**
 * Al marcar un gasto como pagado pregunta con qué se pagó (sugiere el que
 * tenía o una transferencia). Desmarcar no pregunta nada.
 *
 * Uso: `const pay = usePayPrompt(currency)`, `pay.toggle(expense)` y renderizar `pay.element`.
 */
export function usePayPrompt(currency: string) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { data: catalog } = useCatalog();
  const { markPaid, setStatus } = useExpenseMutations();
  const { create: createMethod } = usePaymentMethodMutations();
  const [expense, setExpense] = useState<Expense | null>(null);
  const [selected, setSelected] = useState<string>(NONE);

  const methods = catalog?.paymentMethods ?? [];
  const hasTransfer = methods.some((m) => m.type === 'bank_transfer');

  const ask = (e: Expense) => {
    setSelected(suggestPaymentMethodId(e, methods) ?? NONE);
    setExpense(e);
  };

  const toggle = (e: Expense) => {
    if (e.status === 'paid') setStatus.mutate({ id: e.id, status: 'pending' });
    else ask(e);
  };

  const close = () => setExpense(null);

  const confirm = () => {
    if (!expense) return;
    markPaid.mutate({ id: expense.id, paymentMethodId: selected === NONE ? null : selected }, { onSuccess: close });
  };

  const addTransfer = () =>
    createMethod.mutate(
      { name: 'Transferencia', type: 'bank_transfer', issuer: null, lastFour: null, closingDay: null, dueDay: null },
      { onSuccess: (m) => setSelected(m.id) },
    );

  const element = (
    <Modal visible={expense !== null} transparent animationType="slide" onRequestClose={close}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Cerrar" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
          <View style={s.handle} />
          <View>
            <Text style={s.title}>¿Con qué pagaste?</Text>
            {expense ? (
              <Text style={s.subtitle}>
                {expense.concept} · {formatMoney(expense.amount, currency)}
              </Text>
            ) : null}
          </View>
          <ScrollView contentContainerStyle={s.chips}>
            {methods.map((m) => (
              <Chip key={m.id} label={m.name} selected={selected === m.id} onPress={() => setSelected(m.id)} />
            ))}
            {!hasTransfer ? (
              <Chip label="Transferencia" icon="plus" onPress={addTransfer} />
            ) : null}
            <Chip label="Sin especificar" selected={selected === NONE} onPress={() => setSelected(NONE)} />
          </ScrollView>
          <View style={s.actions}>
            <Button label="Marcar pagado" icon="check" onPress={confirm} loading={markPaid.isPending} />
            <Button label="Cancelar" variant="ghost" onPress={close} />
          </View>
        </View>
      </View>
    </Modal>
  );

  return { toggle, ask, element };
}
