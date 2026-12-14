import { Stack, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Platform, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LocalFile } from '../../domain/entities/Attachment';
import type { Category } from '../../domain/entities/Category';
import type { Expense, ExpenseStatus } from '../../domain/entities/Expense';
import { PAYMENT_METHOD_TYPE_LABEL, type PaymentMethod } from '../../domain/entities/PaymentMethod';
import { ValidationError } from '../../domain/errors';
import { Period } from '../../domain/value-objects/Period';
import { parseAmount } from '../../domain/value-objects/parseAmount';
import { nextDueDateForDay } from '../../domain/services/DueReminders';
import { useReminders } from '../providers/RemindersProvider';
import { AttachmentsCard } from '../components/AttachmentsCard';
import { DateField } from '../components/DateField';
import { DetailList } from '../components/DetailList';
import { categoryIconName, Icon, PAYMENT_METHOD_ICONS } from '../components/Icon';
import { KeyboardAwareScrollView } from '../components/KeyboardAwareScrollView';
import { Button, Card, Chip, ChipGroup, Field, LoadingView, SegmentedControl, TextField } from '../components/ui';
import { formatMoney, todayISO } from '../format';
import { useAttachmentMutations } from '../hooks/useAttachments';
import { useCatalog, useExpense, useExpenseItems, useExpenseMutations } from '../hooks/useExpenses';
import { useMembers } from '../hooks/useManagement';
import { memberLabel } from '../../domain/entities/Household';
import { useHousehold, useSelectedPeriod } from '../providers/AppProviders';
import { makeStyles, spacing, useTheme } from '../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, paddingBottom: 32, gap: spacing.lg },
  amountBlock: { alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.sm },
  amountLabel: { fontSize: 13, fontWeight: '600', color: c.textSecondary },
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: spacing.xs },
  currency: { fontSize: 34, fontWeight: '700', color: c.textTertiary, marginRight: 6 },
  amountInput: {
    fontSize: 46,
    fontWeight: '800',
    letterSpacing: -1,
    color: c.textPrimary,
    minWidth: 80,
    maxWidth: 260,
    flexShrink: 1,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  amountError: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  amountErrorText: { color: c.increase, fontSize: 12, fontWeight: '500' },
  cardTitle: { fontSize: 12, fontWeight: '700', color: c.textTertiary, letterSpacing: 0.6, marginBottom: spacing.lg },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginBottom: spacing.xl },
  switchIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.accentMuted, alignItems: 'center', justifyContent: 'center' },
  switchText: { flex: 1 },
  switchTitle: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  switchHint: { fontSize: 12, color: c.textSecondary, marginTop: 2, lineHeight: 17 },
  sourceNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: c.accentMuted,
    borderRadius: 12,
    padding: spacing.md,
  },
  sourceNoteText: { fontSize: 13, color: c.accent, flex: 1, fontWeight: '500' },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
    backgroundColor: c.background,
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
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
  hasDueDate: boolean;
  dueDate: string;
  /** true si la persona tocó la fecha de vencimiento (no se pisa con la sugerencia de la tarjeta). */
  dueTouched: boolean;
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

/** Estado inicial: vacío al crear, o con los datos del gasto al editar. */
function initialForm(existing: Expense | null, categories: Category[], period: Period): FormState {
  if (!existing) {
    return {
      concept: '',
      amount: '',
      expenseDate: initialDate(period),
      rootCategoryId: null,
      categoryId: null,
      paymentMethodId: null,
      status: 'pending',
      notes: '',
      makeRecurring: false,
      hasDueDate: false,
      dueDate: initialDate(period),
      dueTouched: false,
    };
  }
  const cat = categories.find((c) => c.id === existing.categoryId);
  return {
    concept: existing.concept,
    amount: String(existing.amount).replace('.', ','),
    expenseDate: existing.expenseDate,
    rootCategoryId: cat?.parentId ?? cat?.id ?? null,
    categoryId: existing.categoryId,
    paymentMethodId: existing.paymentMethodId,
    status: existing.status,
    notes: existing.notes ?? '',
    makeRecurring: false,
    hasDueDate: Boolean(existing.dueDate),
    dueDate: existing.dueDate ?? existing.expenseDate,
    dueTouched: Boolean(existing.dueDate),
  };
}

const EMPTY_CATALOG: { categories: Category[]; paymentMethods: PaymentMethod[] } = { categories: [], paymentMethods: [] };

/** Formulario de carga rápida. Sin `expenseId` crea; con `expenseId` edita. */
export function ExpenseFormScreen({ expenseId }: { expenseId?: string }) {
  const { period } = useSelectedPeriod();
  const catalog = useCatalog();
  const existing = useExpense(expenseId);

  if (catalog.isLoading || (expenseId && existing.isLoading)) return <LoadingView />;

  const data = catalog.data ?? EMPTY_CATALOG;
  const expense = existing.data ?? null;
  return (
    <ExpenseForm
      key={expense?.id ?? 'new'}
      expenseId={expenseId}
      existing={expense}
      catalog={data}
      initial={initialForm(expense, data.categories, period)}
    />
  );
}

function ExpenseForm({
  expenseId,
  existing,
  catalog,
  initial,
}: {
  expenseId?: string;
  existing: Expense | null;
  catalog: { categories: Category[]; paymentMethods: PaymentMethod[] };
  initial: FormState;
}) {
  const s = useStyles();
  const { colors, seriesColor } = useTheme();
  const { prefs: reminderPrefs } = useReminders();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { register, update, remove } = useExpenseMutations();
  const members = useMembers();
  const isEdit = Boolean(expenseId);
  const household = useHousehold();
  const items = useExpenseItems(existing);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pendingFiles, setPendingFiles] = useState<LocalFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const { attachAll } = useAttachmentMutations();
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const { categories } = catalog;
  const roots = useMemo(() => categories.filter((c) => !c.parentId), [categories]);
  const childrenOf = (rootId: string | null) => (rootId ? categories.filter((c) => c.parentId === rootId) : []);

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

  /** Al elegir una tarjeta con día de vencimiento, se propone la próxima fecha (editable). */
  const selectPaymentMethod = (m: PaymentMethod) => {
    setForm((f) => {
      const deselect = f.paymentMethodId === m.id;
      const next = { ...f, paymentMethodId: deselect ? null : m.id };
      if (!deselect && m.dueDay && !f.dueTouched) {
        next.hasDueDate = true;
        next.dueDate = nextDueDateForDay(m.dueDay, f.expenseDate);
      }
      return next;
    });
  };

  const reminderHint = !reminderPrefs.enabled
    ? 'Los avisos están desactivados en Ajustes.'
    : [reminderPrefs.dayBefore && 'el día anterior', reminderPrefs.sameDay && 'el mismo día'].filter(Boolean).join(' y ') +
      ` a las ${String(reminderPrefs.hour).padStart(2, '0')}:${String(reminderPrefs.minute).padStart(2, '0')}, mientras siga pendiente.`;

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
            dueDate: form.hasDueDate ? form.dueDate : null,
            status: form.status,
            notes: form.notes.trim() || null,
          },
        });
      } else {
        const created = await register.mutateAsync({
          concept: form.concept,
          amount: form.amount,
          expenseDate: form.expenseDate,
          categoryId: categoryId ?? '',
          paymentMethodId: form.paymentMethodId,
          dueDate: form.hasDueDate ? form.dueDate : null,
          status: form.status,
          notes: form.notes,
          makeRecurring: form.makeRecurring,
        });
        if (pendingFiles.length) {
          setUploading(true);
          const failed = await attachAll(created.id, pendingFiles).finally(() => setUploading(false));
          if (failed.length) {
            const msg = `El gasto se guardó, pero no se pudo subir: ${failed.join(', ')}. Abrilo y probá de nuevo.`;
            if (Platform.OS === 'web') setErrors({ file: msg });
            else Alert.alert('Comprobantes', msg);
            if (Platform.OS === 'web') return;
          }
        }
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
    Alert.alert('Eliminar gasto', 'Va a quedar en Ajustes › Hogar › Gastos eliminados, donde cualquiera del hogar lo puede restaurar.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => void doDelete() },
    ]);
  };

  const children = childrenOf(form.rootCategoryId);
  const saving = register.isPending || update.isPending || uploading;

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: isEdit ? 'Editar gasto' : 'Nuevo gasto' }} />
      <KeyboardAwareScrollView contentContainerStyle={s.content}>
        {existing ? (
          <View style={s.sourceNote}>
            <Icon name="info" size={16} color={colors.accent} />
            <Text style={s.sourceNoteText}>
              {existing.sourceType === 'recurring' || !existing.createdBy
                ? SOURCE_LABEL[existing.sourceType]
                : `Cargado por ${memberLabel(existing.createdBy, members.data ?? [])}`}
              {existing.isEstimated ? ' · monto estimado, confirmalo con la factura' : ''}
            </Text>
          </View>
        ) : null}

        <View style={s.amountBlock}>
          <Text style={s.amountLabel}>Monto</Text>
          <View style={s.amountRow}>
            <Text style={s.currency}>$</Text>
            <TextInput
              value={form.amount}
              onChangeText={(v) => set('amount', v)}
              placeholder="0"
              placeholderTextColor={colors.textTertiary}
              selectionColor={colors.accent}
              keyboardType="decimal-pad"
              autoFocus={!isEdit}
              style={[s.amountInput, Platform.OS === 'web' &&
                  ({ outlineStyle: 'none', width: Math.min(260, Math.max(1, form.amount.length) * 28 + 12) } as object)]}
              accessibilityLabel="Monto"
            />
          </View>
          {errors.amount ? (
            <View style={s.amountError}>
              <Icon name="alert-circle" size={13} color={colors.increase} />
              <Text style={s.amountErrorText}>{errors.amount}</Text>
            </View>
          ) : null}
        </View>

        <Card>
          <Text style={s.cardTitle}>DETALLE</Text>
          <Field label="Categoría" error={errors.categoryId}>
            {roots.length === 0 ? (
              <View style={s.sourceNote}>
                <Icon name="alert-triangle" size={16} color={colors.accent} />
                <Text style={s.sourceNoteText}>
                  No hay categorías cargadas. Falta aplicar la migración de categorías base en Supabase
                  (supabase/migrations/20261201000100_base_categories.sql).
                </Text>
              </View>
            ) : null}
            <ChipGroup>
              {roots.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  icon={categoryIconName(c)}
                  iconColor={seriesColor(c.color)}
                  selected={form.rootCategoryId === c.id}
                  onPress={() => selectRoot(c)}
                />
              ))}
            </ChipGroup>
            {children.length > 0 ? (
              <View style={{ marginTop: spacing.md }}>
                <ChipGroup>
                  {children.map((c) => (
                    <Chip
                      key={c.id}
                      label={c.name}
                      icon={categoryIconName(c)}
                      iconColor={seriesColor(c.color)}
                      selected={form.categoryId === c.id}
                      onPress={() => selectChild(c)}
                    />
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
        </Card>

        <Card>
          <Text style={s.cardTitle}>PAGO</Text>
          <Field label="Medio de pago">
            <ChipGroup scroll>
              {(catalog.paymentMethods).map((m) => (
                <Chip
                  key={m.id}
                  label={m.name}
                  icon={PAYMENT_METHOD_ICONS[m.type]}
                  selected={form.paymentMethodId === m.id}
                  onPress={() => selectPaymentMethod(m)}
                />
              ))}
            </ChipGroup>
            {catalog.paymentMethods.length === 0 ? (
              <Text style={s.switchHint}>Agregá tarjetas en Ajustes ({PAYMENT_METHOD_TYPE_LABEL.credit_card}).</Text>
            ) : null}
          </Field>

          <Field label="Estado">
            <SegmentedControl
              value={form.status}
              onChange={(v) => set('status', v)}
              options={[
                { value: 'pending', label: 'Pendiente', icon: 'clock' },
                { value: 'paid', label: 'Pagado', icon: 'check' },
              ]}
            />
          </Field>

          <View style={s.switchRow}>
            <View style={s.switchIcon}>
              <Icon name="bell" size={18} color={colors.accent} />
            </View>
            <View style={s.switchText}>
              <Text style={s.switchTitle}>Fecha de vencimiento</Text>
              <Text style={s.switchHint}>
                {form.hasDueDate ? `Te avisamos ${reminderHint}` : 'Para facturas y resúmenes con fecha límite de pago.'}
              </Text>
            </View>
            <Switch
              value={form.hasDueDate}
              onValueChange={(v) => setForm((f) => ({ ...f, hasDueDate: v, dueTouched: true }))}
              trackColor={{ true: colors.accent, false: colors.border }}
              thumbColor="#FFFFFF"
              accessibilityLabel="Tiene fecha de vencimiento"
            />
          </View>
          {form.hasDueDate ? (
            <Field label="Vence el" error={errors.dueDate}>
              <DateField value={form.dueDate} onChange={(v) => setForm((f) => ({ ...f, dueDate: v, dueTouched: true }))} />
            </Field>
          ) : null}
        </Card>

        {items.data?.length ? (
          <Card>
            <Text style={s.cardTitle}>DETALLE DEL RESUMEN · {items.data.length} CONSUMOS</Text>
            <DetailList details={items.data} money={(n) => formatMoney(n, household.currency)} />
          </Card>
        ) : null}

        <AttachmentsCard expenseId={expenseId} pending={pendingFiles} onPendingChange={setPendingFiles} />
        {errors.file ? <Text style={{ color: colors.increase, fontSize: 13 }}>{errors.file}</Text> : null}

        <Card>
          <Text style={s.cardTitle}>OPCIONES</Text>
          {!isEdit ? (
            <View style={s.switchRow}>
              <View style={s.switchIcon}>
                <Icon name="repeat" size={18} color={colors.accent} />
              </View>
              <View style={s.switchText}>
                <Text style={s.switchTitle}>Recurrente mensual</Text>
                <Text style={s.switchHint}>Se pre-carga cada mes con el último monto, listo para completar.</Text>
              </View>
              <Switch
                value={form.makeRecurring}
                onValueChange={(v) => set('makeRecurring', v)}
                trackColor={{ true: colors.accent, false: colors.border }}
                thumbColor="#FFFFFF"
                accessibilityLabel="Recurrente mensual"
              />
            </View>
          ) : null}

          <Field label="Notas (opcional)">
            <TextField
              value={form.notes}
              onChangeText={(v) => set('notes', v)}
              placeholder="Nro. de factura, observaciones…"
              multiline
              style={{ minHeight: 88, paddingTop: spacing.md, textAlignVertical: 'top' }}
            />
          </Field>
        </Card>
      </KeyboardAwareScrollView>

      <View style={[s.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <Button label={isEdit ? 'Guardar cambios' : 'Guardar gasto'} icon="check" onPress={save} loading={saving} />
        {isEdit ? <Button label="Eliminar gasto" icon="trash-2" variant="danger" onPress={confirmDelete} loading={remove.isPending} /> : null}
      </View>
    </View>
  );
}
