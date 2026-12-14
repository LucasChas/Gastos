import type {
  AdapterDescriptor,
  AdapterValidationResult,
  ExpenseIngestionAdapter,
  IngestionContext,
  IngestionResult,
  IngestionWarning,
} from '../../../application/ports/ExpenseIngestionAdapter';
import type { ExpenseDraft } from '../../../domain/entities/Expense';
import { Period } from '../../../domain/value-objects/Period';
import { parseAmount } from '../../../domain/value-objects/parseAmount';

/**
 * Ítem crudo que devuelve cualquier fuente automática (una factura del portal
 * de la distribuidora, un movimiento bancario, el total de un resumen PDF).
 */
export interface RawStatementItem {
  /** Id estable en el origen: nro. de factura, id de transacción, nro. de resumen. */
  externalId: string;
  description: string;
  amount: number | string;
  /** 'YYYY-MM-DD' */
  date: string;
  dueDate?: string | null;
  /** 'YYYY-MM' — mes al que imputa, si difiere de `date`. */
  periodKey?: string | null;
  categoryHint?: string;
  status?: 'paid' | 'pending';
  /** Fecha de pago 'YYYY-MM-DD' si el comprobante ya figura pagado. */
  paidDate?: string | null;
  notes?: string | null;
  /** true si el monto puede cambiar (ej. consumo en dólares). */
  isEstimated?: boolean;
  raw?: unknown;
}

/**
 * Template Method para adaptadores automáticos: las subclases sólo implementan
 * `fetchItems` (cómo obtener los datos); la traducción a `ExpenseDraft`, la
 * trazabilidad y los warnings son comunes.
 */
export abstract class BaseAutomatedAdapter<TInput> implements ExpenseIngestionAdapter<TInput> {
  abstract readonly descriptor: AdapterDescriptor;

  abstract validate(input: TInput): AdapterValidationResult;

  protected abstract fetchItems(input: TInput, context: IngestionContext): Promise<RawStatementItem[]>;

  /** Pista de categoría por defecto si el ítem no trae una. */
  protected defaultCategoryHint(_input: TInput): string | undefined {
    return undefined;
  }

  /** Prefijo de la referencia externa para evitar colisiones entre proveedores. */
  protected referencePrefix(_input: TInput): string {
    return this.descriptor.id;
  }

  async extract(input: TInput, context: IngestionContext): Promise<IngestionResult> {
    const items = await this.fetchItems(input, context);
    const warnings: IngestionWarning[] = [];
    const drafts: ExpenseDraft[] = [];

    items.forEach((item, index) => {
      const amount = parseAmount(item.amount);
      if (amount === null) {
        warnings.push({ code: 'unparseable_amount', message: `Monto ilegible en "${item.description}"`, draftIndex: index });
        return;
      }
      drafts.push({
        householdId: context.householdId,
        concept: item.description,
        categoryHint: item.categoryHint ?? this.defaultCategoryHint(input),
        amount: Math.abs(amount),
        expenseDate: item.date,
        period: item.periodKey ? Period.parse(item.periodKey) : undefined,
        dueDate: item.dueDate ?? null,
        status: item.status ?? 'pending',
        notes: item.notes ?? null,
        sourceType: this.descriptor.sourceType,
        externalReferenceId: `${this.referencePrefix(input)}:${item.externalId}`,
        isEstimated: item.isEstimated ?? false,
        rawPayload: item.raw,
      });
    });

    return { drafts, warnings, metadata: { adapterId: this.descriptor.id, itemsFound: items.length } };
  }
}
