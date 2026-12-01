import type { RecurringTemplateInput } from '../dto/RecurringTemplateInput';
import type { Period } from '../../domain/value-objects/Period';
import type { IngestExpenses, IngestionSummary } from './IngestExpenses';

/**
 * Pre-carga los gastos fijos del mes desde las plantillas. Idempotente:
 * la referencia externa `tpl:<id>:<YYYY-MM>` y `onDuplicate: 'ignore'`
 * garantizan que dos dispositivos del hogar no dupliquen ni pisen montos.
 */
export class PrepareRecurringExpenses {
  constructor(private readonly ingest: IngestExpenses) {}

  execute(householdId: string, period: Period): Promise<IngestionSummary> {
    return this.ingest.execute<RecurringTemplateInput>(
      'recurring',
      { period },
      { householdId, period },
      { onDuplicate: 'ignore' },
    );
  }
}
