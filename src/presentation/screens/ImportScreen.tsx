import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { parseAmount } from '../../domain/value-objects/parseAmount';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalizeFile } from '../../application/use-cases/ManageAttachments';
import {
  paymentOptionAmount,
  type CardPayment,
  type ImportCandidate,
  type ImportChoice,
  type ImportOutcome,
  type ImportPreview,
} from '../../application/use-cases/ImportStatement';
import type { LocalFile } from '../../domain/entities/Attachment';
import type { Category } from '../../domain/entities/Category';
import { CategoryBadge, Icon } from '../components/Icon';
import { KeyboardAwareScrollView } from '../components/KeyboardAwareScrollView';
import { pickDocuments } from '../components/pickFiles';
import { DetailList } from '../components/DetailList';
import { Button, Card, Chip, ChipGroup, EmptyState, TextField } from '../components/ui';
import { formatMoney, formatShortDate } from '../format';
import { useCatalog, useImportStatement } from '../hooks/useExpenses';
import { useContainer, useHousehold } from '../providers/AppProviders';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 140 },
  title: { fontSize: 20, fontWeight: '800', color: c.textPrimary },
  text: { fontSize: 14, color: c.textSecondary, lineHeight: 20 },
  small: { fontSize: 12, color: c.textTertiary, marginTop: 2 },
  providers: { marginTop: spacing.md, gap: 6 },
  provider: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  providerText: { fontSize: 14, color: c.textPrimary },
  error: { fontSize: 14, color: c.increase, fontWeight: '600', lineHeight: 20 },
  warning: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: c.pendingBg,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  warningText: { flex: 1, fontSize: 13, color: c.textPrimary, lineHeight: 18 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, rowGap: spacing.sm, marginTop: spacing.md },
  sumLabel: { fontSize: 12, color: c.textSecondary },
  sumValue: { fontSize: 17, fontWeight: '800', color: c.textPrimary, fontVariant: ['tabular-nums'] },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
  link: { color: c.accent, fontWeight: '600', fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingVertical: spacing.md },
  divider: { height: 1, backgroundColor: c.border },
  check: { paddingTop: 2 },
  body: { flex: 1, minWidth: 0, gap: 4 },
  concept: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  muted: { opacity: 0.55 },
  amount: { fontSize: 15, fontWeight: '700', color: c.textPrimary, fontVariant: ['tabular-nums'] },
  note: { fontSize: 12, color: c.textSecondary, lineHeight: 16 },
  noteStrong: { fontSize: 12, color: c.pending, fontWeight: '600', lineHeight: 16 },
  category: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    paddingVertical: 3,
    paddingLeft: 3,
    paddingRight: 10,
    marginTop: 2,
  },
  categoryText: { fontSize: 12, fontWeight: '600', color: c.textPrimary },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: radius.lg + 4,
    borderTopRightRadius: radius.lg + 4,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: '75%',
  },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: c.textPrimary },
  group: { fontSize: 12, fontWeight: '700', color: c.textTertiary, letterSpacing: 0.5, marginTop: spacing.sm, marginBottom: 6 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: c.textPrimary, marginBottom: spacing.sm },
  option: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingVertical: spacing.sm },
  optionBody: { flex: 1, minWidth: 0 },
  optionLabel: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
}));

type Step =
  | { name: 'pick' }
  | { name: 'review'; file: LocalFile; preview: ImportPreview }
  | { name: 'done'; outcome: ImportOutcome; preview: ImportPreview };

/**
 * Importar una factura o un resumen en PDF (Release 2.2/2.3): elegir el archivo,
 * revisar lo que se leyó (lo repetido arranca destildado) y cargarlo.
 */
export function ImportScreen() {
  const s = useStyles();
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { adapters, mode } = useContainer();
  const household = useHousehold();
  const catalog = useCatalog();
  const { preview, confirm } = useImportStatement();
  const [step, setStep] = useState<Step>({ name: 'pick' });
  const [choices, setChoices] = useState<Record<string, ImportChoice>>({});
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ImportCandidate | null>(null);
  const [optionId, setOptionId] = useState<CardPayment['optionId']>('total');
  const [customAmount, setCustomAmount] = useState('');
  const [removeIds, setRemoveIds] = useState<Set<string>>(new Set());

  const providers = adapters.list().find((a) => a.id === 'pdf')?.providers ?? [];
  const categories = useMemo(() => catalog.data?.categories ?? [], [catalog.data]);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const money = (n: number) => formatMoney(n, household.currency);

  const pick = async () => {
    setError(null);
    try {
      const [picked] = await pickDocuments(true);
      if (!picked) return;
      const file = normalizeFile(picked);
      const result = await preview.mutateAsync(file);
      setChoices(Object.fromEntries(result.candidates.map((c) => [c.key, { selected: c.selected, categoryId: c.categoryId }])));
      setOptionId('total');
      setCustomAmount('');
      // E3: las compras cargadas a mano que están en el resumen se proponen quitar.
      setRemoveIds(new Set(result.duplicates.map((d) => d.expense.id)));
      setStep({ name: 'review', file, preview: result });
    } catch (e) {
      setError((e as Error).message || 'No se pudo leer el PDF.');
    }
  };

  const save = async () => {
    if (step.name !== 'review') return;
    setError(null);
    try {
      let payment: CardPayment | undefined;
      if (step.preview.statement.kind === 'card_statement') {
        if (optionId === 'custom') {
          const amount = parseAmount(customAmount);
          if (amount === null || amount <= 0) return setError('Ingresá cuánto vas a pagar.');
          payment = { optionId: 'custom', amount };
        } else payment = { optionId };
      }
      const outcome = await confirm.mutateAsync({
        preview: step.preview,
        confirmation: { choices, payment, removeExpenseIds: [...removeIds] },
        file: step.file,
      });
      setStep({ name: 'done', outcome, preview: step.preview });
    } catch (e) {
      setError((e as Error).message || 'No se pudo cargar. No se guardó nada nuevo; probá de nuevo.');
    }
  };

  if (mode === 'demo') {
    return (
      <View style={[s.screen, { padding: spacing.lg }]}>
        <EmptyState icon="file-text" title="No disponible en modo demo" text="Para leer PDF hace falta la conexión con Supabase." />
      </View>
    );
  }

  if (step.name === 'done') {
    const { outcome } = step;
    const total = outcome.created.length + outcome.updated.length + outcome.completed.length;
    return (
      <ScrollView style={s.screen} contentContainerStyle={s.content}>
        <Card>
          <Icon name="check-circle" size={32} color={colors.paid} />
          <Text style={[s.title, { marginTop: spacing.md }]}>
            {total === 1 ? 'Se cargó 1 gasto' : `Se cargaron ${total} gastos`}
          </Text>
          <View style={{ marginTop: spacing.sm, gap: 4 }}>
            {outcome.created.length ? <Text style={s.text}>• {outcome.created.length} nuevos</Text> : null}
            {outcome.completed.length ? (
              <Text style={s.text}>• {outcome.completed.length} gasto fijo completado con el monto real</Text>
            ) : null}
            {outcome.updated.length ? <Text style={s.text}>• {outcome.updated.length} ya importados, actualizados</Text> : null}
            {outcome.detailCount ? <Text style={s.text}>• {outcome.detailCount} consumos guardados como detalle del gasto</Text> : null}
            {outcome.removed ? <Text style={s.text}>• {outcome.removed} cargados a mano quitados (ya están en el resumen)</Text> : null}
            {outcome.attachedTo ? <Text style={s.text}>• El PDF quedó adjunto como comprobante</Text> : null}
          </View>
          {outcome.attachmentError ? <Text style={[s.error, { marginTop: spacing.md }]}>No se pudo adjuntar el PDF: {outcome.attachmentError}</Text> : null}
        </Card>
        <Button label="Ver mis gastos" icon="list" onPress={() => router.back()} />
        <Button label="Importar otro PDF" variant="secondary" icon="file-plus" onPress={() => setStep({ name: 'pick' })} />
      </ScrollView>
    );
  }

  if (step.name === 'pick') {
    return (
      <ScrollView style={s.screen} contentContainerStyle={s.content}>
        <Card>
          <Text style={s.title}>Importar factura o resumen</Text>
          <Text style={[s.text, { marginTop: spacing.sm }]}>
            Elegí el PDF que te mandó el proveedor. La app lo lee, te muestra lo que encontró y vos confirmás qué cargar. Si
            algo ya está cargado, aparece destildado.
          </Text>
          <View style={s.providers}>
            {providers.map((p) => (
              <View key={p} style={s.provider}>
                <Icon name="check" size={16} color={colors.paid} />
                <Text style={s.providerText}>{p}</Text>
              </View>
            ))}
          </View>
        </Card>
        {error ? <Text style={s.error}>{error}</Text> : null}
        <Button label="Elegir PDF" icon="file-text" onPress={() => void pick()} loading={preview.isPending} />
        {preview.isPending ? <Text style={[s.small, { textAlign: 'center' }]}>Leyendo el PDF…</Text> : null}
      </ScrollView>
    );
  }

  const { statement, candidates, duplicates } = step.preview;
  const isCard = statement.kind === 'card_statement';
  const setChoice = (key: string, change: Partial<ImportChoice>) =>
    setChoices((prev) => ({ ...prev, [key]: { ...prev[key], ...change } }));
  const categorySheet = (
    <CategorySheet
      visible={editing !== null}
      categories={categories}
      selectedId={editing ? choices[editing.key]?.categoryId : undefined}
      onClose={() => setEditing(null)}
      onSelect={(id) => {
        if (editing) setChoice(editing.key, { categoryId: id, selected: true });
        setEditing(null);
      }}
    />
  );
  const warningList = statement.warnings.map((w) => (
    <View key={w} style={s.warning}>
      <Icon name="alert-triangle" size={16} color={colors.pending} />
      <Text style={s.warningText}>{w}</Text>
    </View>
  ));

  if (isCard) {
    const candidate = candidates[0];
    const choice = candidate ? choices[candidate.key] : undefined;
    const category = candidate ? (byId.get(choice?.categoryId ?? candidate.categoryId) ?? null) : null;
    const options = statement.paymentOptions ?? [];
    const custom = parseAmount(customAmount);
    const chosen =
      optionId === 'custom'
        ? custom
        : (() => {
            const option = options.find((o) => o.id === optionId);
            return option ? paymentOptionAmount(statement, option) : (candidate?.amount ?? statement.total);
          })();
    const toggleRemove = (id: string) =>
      setRemoveIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    return (
      <View style={s.screen}>
        <KeyboardAwareScrollView contentContainerStyle={s.content}>
          <Card>
            <Text style={s.title}>{statement.title}</Text>
            <Text style={s.small}>
              Resumen {statement.reference}
              {statement.dueDate ? ` · vence ${formatShortDate(statement.dueDate)}` : ''}
            </Text>
            <View style={s.summary}>
              <View>
                <Text style={s.sumLabel}>Total del resumen</Text>
                <Text style={s.sumValue}>
                  {money(statement.total)}
                  {statement.totalUsd ? ` + u$s ${statement.totalUsd.toFixed(2).replace('.', ',')}` : ''}
                </Text>
              </View>
              {candidate ? (
                <View>
                  <Text style={s.sumLabel}>En pesos</Text>
                  <Text style={s.sumValue}>
                    {candidate.item.isEstimated ? '≈ ' : ''}
                    {money(candidate.amount)}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={[s.text, { marginTop: spacing.md }]}>
              Se carga como un solo gasto; los {statement.details?.length ?? 0} consumos quedan guardados como detalle.
            </Text>
            {candidate?.note ? <Text style={[s.noteStrong, { marginTop: spacing.sm }]}>{candidate.note}</Text> : null}
            {candidate ? (
              <Pressable
                style={[s.category, { marginTop: spacing.md }]}
                onPress={() => setEditing(candidate)}
                accessibilityRole="button"
                accessibilityLabel="Cambiar categoría"
              >
                <CategoryBadge category={category} size={20} />
                <Text style={s.categoryText}>{category?.name ?? 'Elegir categoría'}</Text>
                <Icon name="chevron-down" size={14} color={colors.textSecondary} />
              </Pressable>
            ) : null}
          </Card>

          {warningList}

          <Card>
            <Text style={s.sectionTitle}>¿Cuánto vas a pagar?</Text>
            {options.map((o) => (
              <PaymentRow
                key={o.id}
                label={o.label}
                amount={`${o.plusUsd && statement.usdRate ? '≈ ' : ''}${money(paymentOptionAmount(statement, o))}`}
                detail={o.detail}
                selected={optionId === o.id}
                onPress={() => setOptionId(o.id)}
              />
            ))}
            <PaymentRow
              label="Otro monto"
              amount=""
              detail="Si vas a pagar otra cosa, escribila."
              selected={optionId === 'custom'}
              onPress={() => setOptionId('custom')}
            />
            {optionId === 'custom' ? (
              <TextField
                value={customAmount}
                onChangeText={setCustomAmount}
                placeholder="Monto a pagar"
                keyboardType="decimal-pad"
                icon="dollar-sign"
                autoFocus
              />
            ) : null}
          </Card>

          {duplicates.length ? (
            <Card>
              <Text style={s.sectionTitle}>Ya cargados a mano</Text>
              <Text style={s.text}>
                Estas compras ya están en el resumen. Las tildadas se quitan para que no se cuenten dos veces (quedan en
                Eliminados).
              </Text>
              {duplicates.map((d, i) => {
                const checked = removeIds.has(d.expense.id);
                return (
                  <View key={d.expense.id}>
                    {i > 0 ? <View style={s.divider} /> : null}
                    <Pressable
                      style={s.row}
                      onPress={() => toggleRemove(d.expense.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                      accessibilityLabel={`Quitar ${d.expense.concept}`}
                    >
                      <Icon
                        name={checked ? 'check-square' : 'square'}
                        size={22}
                        color={checked ? colors.accent : colors.textTertiary}
                      />
                      <View style={s.body}>
                        <Text style={s.concept} numberOfLines={2}>
                          {d.expense.concept}
                        </Text>
                        <Text style={s.note}>
                          {formatShortDate(d.expense.expenseDate)} · en el resumen: {d.detail.description}
                        </Text>
                      </View>
                      <Text style={s.amount}>{money(d.expense.amount)}</Text>
                    </Pressable>
                  </View>
                );
              })}
            </Card>
          ) : null}

          <Card>
            <Text style={s.sectionTitle}>Detalle del resumen</Text>
            <DetailList details={statement.details ?? []} money={money} />
          </Card>
          {error ? <Text style={s.error}>{error}</Text> : null}
        </KeyboardAwareScrollView>

        <View style={[s.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          <Button
            label={chosen ? `Cargar resumen · ${money(chosen)}` : 'Cargar resumen'}
            icon="check"
            onPress={() => void save()}
            loading={confirm.isPending}
            disabled={!candidate || !choice?.selected}
          />
          <Button label="Elegir otro PDF" variant="ghost" onPress={() => setStep({ name: 'pick' })} disabled={confirm.isPending} />
        </View>
        {categorySheet}
      </View>
    );
  }

  const selected = candidates.filter((c) => choices[c.key]?.selected);
  const selectedTotal = selected.reduce((sum, c) => sum + c.amount, 0);
  const setAll = (value: boolean) =>
    setChoices((prev) => Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, { ...v, selected: value }])));

  return (
    <View style={s.screen}>
      <ScrollView contentContainerStyle={s.content}>
        <Card>
          <Text style={s.title}>{statement.title}</Text>
          <Text style={s.small}>
            Factura {statement.reference}
            {statement.dueDate ? ` · vence ${formatShortDate(statement.dueDate)}` : ''}
          </Text>
          <View style={s.summary}>
            <View>
              <Text style={s.sumLabel}>Total del PDF</Text>
              <Text style={s.sumValue}>{money(statement.total)}</Text>
            </View>
            <View>
              <Text style={s.sumLabel}>A cargar ({selected.length})</Text>
              <Text style={s.sumValue}>{money(selectedTotal)}</Text>
            </View>
          </View>
        </Card>

        {warningList}

        <Card>
          <View style={s.listHeader}>
            <Text style={s.sumLabel}>{candidates.length === 1 ? '1 gasto' : `${candidates.length} gastos`}</Text>
            {candidates.length > 1 ? (
              <Pressable onPress={() => setAll(selected.length !== candidates.length)} hitSlop={8}>
                <Text style={s.link}>{selected.length === candidates.length ? 'Destildar todo' : 'Tildar todo'}</Text>
              </Pressable>
            ) : null}
          </View>
          {candidates.map((c, i) => (
            <CandidateRow
              key={c.key}
              candidate={c}
              choice={choices[c.key]}
              category={byId.get(choices[c.key]?.categoryId ?? c.categoryId) ?? null}
              divider={i > 0}
              money={money}
              onToggle={() => setChoice(c.key, { selected: !choices[c.key]?.selected })}
              onCategory={() => setEditing(c)}
            />
          ))}
        </Card>
        {error ? <Text style={s.error}>{error}</Text> : null}
      </ScrollView>

      <View style={[s.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <Button
          label={selected.length === 1 ? 'Cargar 1 gasto' : `Cargar ${selected.length} gastos`}
          icon="check"
          onPress={() => void save()}
          loading={confirm.isPending}
          disabled={!selected.length}
        />
        <Button label="Elegir otro PDF" variant="ghost" onPress={() => setStep({ name: 'pick' })} disabled={confirm.isPending} />
      </View>
      {categorySheet}
    </View>
  );
}

function PaymentRow({
  label,
  amount,
  detail,
  selected,
  onPress,
}: {
  label: string;
  amount: string;
  detail: string | null;
  selected: boolean;
  onPress: () => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable style={s.option} onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: selected }}>
      <Icon name={selected ? 'check-circle' : 'circle'} size={22} color={selected ? colors.accent : colors.textTertiary} />
      <View style={s.optionBody}>
        <Text style={s.optionLabel}>{label}</Text>
        {detail ? <Text style={s.note}>{detail}</Text> : null}
      </View>
      {amount ? <Text style={s.amount}>{amount}</Text> : null}
    </Pressable>
  );
}

function CandidateRow({
  candidate,
  choice,
  category,
  divider,
  money,
  onToggle,
  onCategory,
}: {
  candidate: ImportCandidate;
  choice: ImportChoice | undefined;
  category: Category | null;
  divider: boolean;
  money: (n: number) => string;
  onToggle: () => void;
  onCategory: () => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const { item } = candidate;
  const checked = Boolean(choice?.selected);
  const details = [formatShortDate(item.date), item.status === 'paid' ? 'ya pagado' : null, item.notes].filter(Boolean).join(' · ');
  return (
    <>
      {divider ? <View style={s.divider} /> : null}
      <View style={s.row}>
        <Pressable
          style={s.check}
          onPress={onToggle}
          hitSlop={10}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={`Cargar ${item.description}`}
        >
          <Icon name={checked ? 'check-square' : 'square'} size={22} color={checked ? colors.accent : colors.textTertiary} />
        </Pressable>
        <View style={[s.body, !checked && s.muted]}>
          <Pressable onPress={onToggle}>
            <Text style={s.concept} numberOfLines={2}>
              {item.description}
            </Text>
            <Text style={s.note} numberOfLines={3}>
              {details}
            </Text>
          </Pressable>
          {candidate.note ? <Text style={s.noteStrong}>{candidate.note}</Text> : null}
          <Pressable style={s.category} onPress={onCategory} accessibilityRole="button" accessibilityLabel="Cambiar categoría">
            <CategoryBadge category={category} size={20} />
            <Text style={s.categoryText}>{category?.name ?? 'Elegir categoría'}</Text>
            <Icon name="chevron-down" size={14} color={colors.textSecondary} />
          </Pressable>
        </View>
        <Text style={[s.amount, !checked && s.muted]}>
          {item.isEstimated ? '≈ ' : ''}
          {money(candidate.amount)}
        </Text>
      </View>
    </>
  );
}

function CategorySheet({
  visible,
  categories,
  selectedId,
  onClose,
  onSelect,
}: {
  visible: boolean;
  categories: Category[];
  selectedId: string | undefined;
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const roots = categories.filter((c) => !c.parentId);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
          <Text style={s.sheetTitle}>Categoría</Text>
          <ScrollView>
            {roots.map((root) => {
              const children = categories.filter((c) => c.parentId === root.id);
              return (
                <View key={root.id}>
                  <Text style={s.group}>{root.name.toUpperCase()}</Text>
                  <ChipGroup>
                    {[root, ...children].map((c) => (
                      <Chip key={c.id} label={c.name} selected={selectedId === c.id} onPress={() => onSelect(c.id)} />
                    ))}
                  </ChipGroup>
                </View>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
