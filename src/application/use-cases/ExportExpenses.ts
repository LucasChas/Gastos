import type { Category } from '../../domain/entities/Category';
import type { Expense } from '../../domain/entities/Expense';
import type { ExpenseItem } from '../../domain/entities/ExpenseItem';
import { memberLabel, type HouseholdMember } from '../../domain/entities/Household';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import type {
  CategoryRepository,
  ExpenseItemRepository,
  ExpenseRepository,
  HouseholdRepository,
  PaymentMethodRepository,
} from '../../domain/repositories';
import type { Period } from '../../domain/value-objects/Period';
import type { ExportStore } from '../ports/ExportStore';
import type { SpreadsheetEncoder, SpreadsheetFormat, SpreadsheetSheet } from '../ports/SpreadsheetEncoder';

export interface ExportRequest {
  from: Period;
  to: Period;
  format: SpreadsheetFormat;
  /** Segunda hoja con el detalle de los resúmenes de tarjeta (sólo Excel). */
  includeDetails: boolean;
}

export interface ExportResult {
  url: string;
  fileName: string;
  expenseCount: number;
  detailCount: number;
}

const SOURCE: Record<Expense['sourceType'], string> = {
  manual: 'Manual',
  recurring: 'Gasto fijo',
  web_scraping: 'Portal',
  api_bank: 'Banco',
  pdf_parser: 'PDF',
  email_parser: 'Mail',
};

/** 'YYYY-MM-DD' (o fecha y hora ISO) → 'DD/MM/YYYY'. */
export const dmy = (iso: string | null | undefined): string | null =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null;

export interface ExportCatalog {
  categories: Category[];
  paymentMethods: PaymentMethod[];
  members: HouseholdMember[];
}

/** Arma las hojas a partir de los datos (función pura, para probarla sin base). */
export function buildExportSheets(
  expenses: Expense[],
  items: ExpenseItem[],
  { categories, paymentMethods, members }: ExportCatalog,
  includeDetails: boolean,
): SpreadsheetSheet[] {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const methodById = new Map(paymentMethods.map((m) => [m.id, m]));
  const sorted = [...expenses].sort(
    (a, b) => a.expenseDate.localeCompare(b.expenseDate) || a.concept.localeCompare(b.concept),
  );
  // Sin "(vos)": el archivo se comparte.
  const who = (id: string | null | undefined) => memberLabel(id, members.map((m) => ({ ...m, isMe: false })));

  const expensesSheet: SpreadsheetSheet = {
    name: 'Gastos',
    columns: [
      { header: 'Fecha', width: 11 },
      { header: 'Mes', width: 9 },
      { header: 'Concepto', width: 34 },
      { header: 'Categoría', width: 18 },
      { header: 'Subcategoría', width: 18 },
      { header: 'Monto', width: 14, type: 'money' },
      { header: 'Estimado', width: 9 },
      { header: 'Estado', width: 10 },
      { header: 'Pagado el', width: 11 },
      { header: 'Medio de pago', width: 18 },
      { header: 'Vence', width: 11 },
      { header: 'Cargado por', width: 14 },
      { header: 'Origen', width: 10 },
      { header: 'Notas', width: 40 },
    ],
    rows: sorted.map((e) => {
      const category = categoryById.get(e.categoryId);
      const parent = category?.parentId ? categoryById.get(category.parentId) : null;
      return [
        dmy(e.expenseDate),
        e.period.key,
        e.concept,
        (parent ?? category)?.name ?? '',
        parent ? (category?.name ?? '') : '',
        e.amount,
        e.isEstimated ? 'sí' : 'no',
        e.status === 'paid' ? 'Pagado' : 'Pendiente',
        dmy(e.paidAt),
        e.paymentMethodId ? (methodById.get(e.paymentMethodId)?.name ?? '') : '',
        dmy(e.dueDate),
        who(e.createdBy),
        SOURCE[e.sourceType],
        e.notes ?? '',
      ];
    }),
  };
  if (!includeDetails || !items.length) return [expensesSheet];

  const expenseById = new Map(expenses.map((e) => [e.id, e]));
  const detailSheet: SpreadsheetSheet = {
    name: 'Detalle de resúmenes',
    columns: [
      { header: 'Resumen', width: 30 },
      { header: 'Mes', width: 9 },
      { header: 'Grupo', width: 20 },
      { header: 'Fecha', width: 11 },
      { header: 'Consumo', width: 34 },
      { header: 'Cuota', width: 10 },
      { header: 'Monto', width: 14, type: 'money' },
      { header: 'U$S', width: 10, type: 'money' },
      { header: 'Notas', width: 30 },
    ],
    rows: items
      .filter((i) => expenseById.has(i.expenseId))
      .sort((a, b) => {
        const ea = expenseById.get(a.expenseId)!;
        const eb = expenseById.get(b.expenseId)!;
        return ea.expenseDate.localeCompare(eb.expenseDate) || a.expenseId.localeCompare(b.expenseId) || a.position - b.position;
      })
      .map((i) => {
        const e = expenseById.get(i.expenseId)!;
        return [e.concept, e.period.key, i.group ?? '', dmy(i.date), i.description, i.installment ?? '', i.amount, i.usdAmount, i.notes ?? ''];
      }),
  };
  return [expensesSheet, detailSheet];
}

/** "gastos-2026-12.xlsx", "gastos-2026.xlsx" o "gastos-2026-01-a-2026-06.csv". */
export function exportFileName(from: Period, to: Period, extension: string): string {
  let range = from.key === to.key ? from.key : `${from.key}-a-${to.key}`;
  if (from.key.endsWith('-01') && to.key.endsWith('-12') && from.key.slice(0, 4) === to.key.slice(0, 4)) range = from.key.slice(0, 4);
  return `gastos-${range}.${extension}`;
}

/** 3.3 — Exportar los gastos de un período a Excel o CSV y obtener un link de descarga. */
export class ExportExpenses {
  constructor(
    private readonly expenses: ExpenseRepository,
    private readonly categories: CategoryRepository,
    private readonly paymentMethods: PaymentMethodRepository,
    private readonly households: HouseholdRepository,
    private readonly items: ExpenseItemRepository,
    private readonly encoder: SpreadsheetEncoder,
    private readonly store: ExportStore,
  ) {}

  async execute(householdId: string, request: ExportRequest): Promise<ExportResult> {
    const [from, to] = request.from.compare(request.to) <= 0 ? [request.from, request.to] : [request.to, request.from];
    const [all, categories, paymentMethods, members] = await Promise.all([
      this.expenses.findByPeriodRange(householdId, from, to),
      this.categories.findAll(householdId, { includeArchived: true }),
      this.paymentMethods.findAll(householdId, { includeInactive: true }),
      this.households.members(householdId),
    ]);
    const expenses = all.filter((e) => !e.deletedAt);
    if (!expenses.length) throw new Error('No hay gastos en ese período.');

    const withDetail = request.includeDetails && request.format === 'xlsx';
    const statementIds = expenses.filter((e) => e.sourceType === 'pdf_parser').map((e) => e.id);
    const items = withDetail && statementIds.length ? await this.items.listForExpenses(statementIds) : [];

    const sheets = buildExportSheets(expenses, items, { categories, paymentMethods, members }, withDetail);
    const file = this.encoder.encode(sheets, request.format);
    const fileName = exportFileName(from, to, file.extension);
    const url = await this.store.save(householdId, fileName, file.bytes, file.contentType);
    return { url, fileName, expenseCount: expenses.length, detailCount: sheets[1]?.rows.length ?? 0 };
  }
}
