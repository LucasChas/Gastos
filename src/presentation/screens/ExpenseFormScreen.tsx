import { Stack, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Switch, Text, View } from 'react-native';
import type { Category } from '../../domain/entities/Category';
import type { Expense, ExpenseStatus } from '../../domain/entities/Expense';
import { PAYMENT_METHOD_TYPE_LABEL } from '../../domain/entities/PaymentMethod';
import { ValidationError } from '../../domain/errors';
import { Period } from '../../domain/value-objects/Period';
import { parseAmount } from '../../domain/value-objects/parseAmount';
import { DateField } from '../components/DateField';
import { Button, Chip, ChipGroup, Field, LoadingView, SegmentedControl, TextField } from '../components/ui';
import { todayISO } from '../format';
import { useCatalog, useExpense, useExpenseMutations } from '../hooks/useExpenses';
import { useSelectedPeriod } from '../providers/AppProviders';
import { makeStyles, spacing, useTheme } from '../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, paddingBottom: 48 },
  amountInput: { fontSize: 28, fontWeight: '800', minHeight: 60, fontVariant: ['tabular-nums'] },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  switchText: { flex: 1 },
  switchTitle: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  switchHint: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
  sourceNote: { fontSize: 12, color: c.textSecondary, marginBottom: spacing.lg },
  actions: { gap: spacing.md, marginTop: spacing.sm },
}));

interface FormState {
  concept: string;
  amount: string;
  expenseDate: string;
  rootCategoryId: string | null;
  categoryId: string | null;
  paymentMethodId: string | null;
  status: ExpenseStatus;
  notes: string;
  makeRecurring: boolean;
}

const SOURCE_LABEL: Record<Expense['sourceType'], string> = {
  manual: 'Carga manual',
  recurring: 'Plantilla de gasto fijo',
  web_scraping: 'Portal del proveedor',
  api_bank: 'Conexión bancaria',
  pdf_parser: 'Resumen PDF',
  email_parser: 'E-mail',
};

function initialDate(period: Period) {
  const today = todayISO();
  return Period.parse(today).equals(period) ? today : period.toISODate();
}

/** Formulario de carga rápida. Sin `expenseId` crea; con `expenseId` edita. */
export function ExpenseFormScreen({ expenseId }: { expenseId?: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { period } = useSelectedPeriod();
  const catalog = useCatalog();
  const existing = useExpense(expenseId);
  const { register, update, remove } = useExpenseMutations();
  const isEdit = Boolean(expenseId);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const [form, setForm] = useState<FormState>({
    concept: '',
    amount: '',
    expenseDate: initialDate(period),
    rootCategoryId: null,
    categoryId: null,
    paymentMethodId: null,
    status: 'pending',
    notes: '',
    makeRecurring: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const categories = catalog.data?.categories ?? [];
  const roots = useMemo(() => categories.filter((c) => !c.parentId), [categories]);
  const childrenOf = (rootId: string | null) => (rootId ? categories.filter((c) => c.parentId === rootId) : []);

  // Cargar datos al editar
  useEffect(() => {
    const e = existing.data;
    if (!e || categories.length === 0) return;
    const cat = categories.find((c) => c.id === e.categoryId);
    setForm({
      concept: e.concept,
      amount: String(e.amount).replace('.', ','),
      expenseDate: e.expenseDate,
      rootCategoryId: cat?.parentId ?? cat?.id ?? null,
      categoryId: e.categoryId,
      paymentMethodId: e.paymentMethodId,
      status: e.status,
      notes: e.notes ?? '',
      makeRecurring: false,
    });
  }, [existing.data, categories]);

  const selectRoot = (root: Category) => {
    const hasChildren = childrenOf(root.id).length > 0;
    setForm((f) => ({ ...f, rootCategoryId: root.id, categoryId: hasChildren ? null : root.id }));
  };

  const selectChild = (child: Category) => {
    setForm((f) => ({
      ...f,
      categoryId: child.id,
      // Autocompleta el concepto con la subcategoría (ej. "Luz") si está vacío.
      concept: f.concept.trim() ? f.concept : child.name,
    }));
  };

  const save = async () => {
    const categoryId = form.categoryId ?? form.rootCategoryId;
    setErrors({});
    try {
      if (isEdit && expenseId) {
        const amount = parseAmount(form.amount);
        const local: Record<string, string> = {};
        if (amount === null || amount < 0) local.amount = 'Ingresá un monto válido';
        if (!categoryId) local.categoryId = 'Elegí una categoría';
        if (Object.keys(local).length) return setErrors(local);
        await update.mutateAsync({
          id: expenseId,
          changes: {
            concept: form.concept,
            amount: amount!,
            expenseDate: form.expenseDate,
            period: Period.parse(form.expenseDate),
            categoryId: categoryId!,
            paymentMethodId: form.paymentMethodId,
            status: form.status,
            notes: form.notes.trim() || null,
          },
        });
      } else {
        await register.mutateAsync({
          concept: form.concept,
          amount: form.amount,
          expenseDate: form.expenseDate,
          categoryId: categoryId ?? '',
          paymentMethodId: form.paymentMethodId,
          status: form.status,
          notes: form.notes,
          makeRecurring: form.makeRecurring,
        });
      }
      close();
    } catch (e) {
      if (e instanceof ValidationError) setErrors(e.issues);
      else Alert.alert('No se pudo guardar', (e as Error).message);
    }
  };

  const confirmDelete = () => {
    if (!expenseId) return;
    const doDelete = async () => {
      await remove.mutateAsync(expenseId);
      close();
    };
    if (Platform.OS === 'web') return void doDelete();
    Alert.alert('Eliminar gasto', '¿Seguro que querés eliminar este gasto?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => void doDelete() },
    ]);
  };

  if (catalog.isLoading || (isEdit && existing.isLoading)) return <LoadingView />;

  const children = childrenOf(form.rootCategoryId);
  const saving = register.isPending || update.isPending;

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: isEdit ? 'Editar gasto' : 'Nuevo gasto' }} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {existing.data && existing.data.sourceType !== 'manual' ? (
          <Text style={s.sourceNote}>
            Origen: {SOURCE_LABEL[existing.data.sourceType]}
            {existing.data.isEstimated ? ' · monto estimado, confirmalo con la factura' : ''}
          </Text>
        ) : null}

        <Field label="Monto" error={errors.amount}>
          <TextField
            value={form.amount}
            onChangeText={(v) => set('amount', v)}
            placeholder="$ 0"
            keyboardType="decimal-pad"
            autoFocus={!isEdit}
            error={Boolean(errors.amount)}
            style={s.amountInput}
            accessibilityLabel="Monto"
          />
        </Field>

        <Field label="Categoría" error={errors.categoryId}>
          <ChipGroup>
            {roots.map((c) => (
              <Chip key={c.id} label={c.name} icon={c.icon} selected={form.rootCategoryId === c.id} onPress={() => selectRoot(c)} />
            ))}
          </ChipGroup>
          {children.length > 0 ? (
            <View style={{ marginTop: spacing.sm }}>
              <ChipGroup>
                {children.map((c) => (
                  <Chip key={c.id} label={c.name} icon={c.icon} selected={form.categoryId === c.id} onPress={() => selectChild(c)} />
                ))}
              </ChipGroup>
            </View>
          ) : null}
        </Field>

        <Field label="Concepto" error={errors.concept}>
          <TextField
            value={form.concept}
            onChangeText={(v) => set('concept', v)}
            placeholder="Ej.: Luz - Edenor, Supermercado, ABL"
            maxLength={120}
            error={Boolean(errors.concept)}
            returnKeyType="next"
          />
        </Field>

        <Field label="Fecha" error={errors.expenseDate}>
          <DateField value={form.expenseDate} onChange={(v) => set('expenseDate', v)} />
        </Field>

        <Field label="Medio de pago">
          <ChipGroup scroll>
            {(catalog.data?.paymentMethods ?? []).map((m) => (
              <Chip
                key={m.id}
                label={m.name}
                icon={m.type === 'credit_card' ? '💳' : m.type === 'cash' ? '💵' : '🏦'}
                selected={form.paymentMethodId === m.id}
                onPress={() => set('paymentMethodId', form.paymentMethodId === m.id ? null : m.id)}
              />
            ))}
          </ChipGroup>
          {catalog.data?.paymentMethods.length === 0 ? (
            <Text style={s.switchHint}>Agregá tarjetas en Ajustes ({PAYMENT_METHOD_TYPE_LABEL.credit_card}).</Text>
          ) : null}
        </Field>

        <Field label="Estado">
          <SegmentedControl
            value={form.status}
            onChange={(v) => set('status', v)}
            options={[
              { value: 'pending', label: '○ Pendiente' },
              { value: 'paid', label: '✓ Pagado' },
            ]}
          />
        </Field>

        {!isEdit ? (
          <Field label="Repetición">
            <View style={s.switchRow}>
              <View style={s.switchText}>
                <Text style={s.switchTitle}>Recurrente mensual</Text>
                <Text style={s.switchHint}>Se pre-carga cada mes con el último monto, listo para completar.</Text>
              </View>
              <Switch
                value={form.makeRecurring}
                onValueChange={(v) => set('makeRecurring', v)}
                trackColor={{ true: colors.accent, false: colors.border }}
                accessibilityLabel="Recurrente mensual"
              />
            </View>
          </Field>
        ) : null}

        <Field label="Notas (opcional)">
          <TextField
            value={form.notes}
            onChangeText={(v) => set('notes', v)}
            placeholder="Nro. de factura, observaciones…"
            multiline
            style={{ minHeight: 80, paddingTop: spacing.md, textAlignVertical: 'top' }}
          />
        </Field>

        <View style={s.actions}>
          <Button label={isEdit ? 'Guardar cambios' : 'Guardar gasto'} onPress={save} loading={saving} />
          {isEdit ? <Button label="Eliminar" variant="danger" onPress={confirmDelete} loading={remove.isPending} /> : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
