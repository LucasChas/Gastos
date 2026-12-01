import type {
  AdapterDescriptor,
  AdapterValidationResult,
  IngestionContext,
} from '../../../application/ports/ExpenseIngestionAdapter';
import { BaseAutomatedAdapter, type RawStatementItem } from './BaseAutomatedAdapter';

export interface ApiBankInput {
  /** Id de la conexión OAuth / open banking guardada en el backend. */
  connectionId: string;
  /** 'YYYY-MM-DD' */
  from: string;
  /** 'YYYY-MM-DD' */
  to: string;
  /** Medio de pago de la app al que se asocian los movimientos. */
  paymentMethodId?: string;
}

/** Puerto hacia el agregador bancario (se invoca vía Edge Function). */
export interface BankApiGateway {
  fetchTransactions(request: ApiBankInput & { householdId: string }, signal?: AbortSignal): Promise<RawStatementItem[]>;
}

export class ApiBankAdapter extends BaseAutomatedAdapter<ApiBankInput> {
  readonly descriptor: AdapterDescriptor = {
    id: 'bank_api',
    sourceType: 'api_bank',
    displayName: 'Cuenta bancaria / tarjeta',
    mode: 'automated',
    capabilities: {
      requiresCredentials: true,
      requiresFile: false,
      supportsPeriodSelection: true,
      runsServerSide: true,
    },
  };

  constructor(private readonly gateway: BankApiGateway) {
    super();
  }

  validate(input: ApiBankInput): AdapterValidationResult {
    const errors: Record<string, string> = {};
    if (!input.connectionId) errors.connectionId = 'Falta vincular la cuenta';
    if (!input.from || !input.to || input.from > input.to) errors.range = 'Rango de fechas inválido';
    return Object.keys(errors).length ? { ok: false, errors } : { ok: true };
  }

  protected async fetchItems(input: ApiBankInput, context: IngestionContext): Promise<RawStatementItem[]> {
    const items = await this.gateway.fetchTransactions({ ...input, householdId: context.householdId }, context.signal);
    // Los débitos bancarios ya están pagados.
    return items.map((i) => ({ ...i, status: i.status ?? 'paid' }));
  }

  protected override referencePrefix(input: ApiBankInput): string {
    return `bank.${input.connectionId}`;
  }
}
