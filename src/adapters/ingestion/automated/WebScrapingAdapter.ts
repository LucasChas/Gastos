import type {
  AdapterDescriptor,
  AdapterValidationResult,
  IngestionContext,
} from '../../../application/ports/ExpenseIngestionAdapter';
import type { Period } from '../../../domain/value-objects/Period';
import { BaseAutomatedAdapter, type RawStatementItem } from './BaseAutomatedAdapter';

/** Proveedores con portal web (luz, agua, gas, internet). */
export type ScrapingProviderId = 'edenor' | 'edesur' | 'aysa' | 'metrogas' | 'naturgy' | 'telecentro' | 'personal';

export interface WebScrapingInput {
  providerId: ScrapingProviderId;
  /**
   * Referencia a credenciales guardadas en Supabase Vault (NUNCA la contraseña
   * en claro: el scraping corre del lado servidor en una Edge Function).
   */
  credentialRef: string;
  /** Nro. de cliente / cuenta en el proveedor. */
  accountNumber?: string;
  period?: Period;
}

/** Puerto hacia el servicio que efectivamente hace el scraping (Edge Function). */
export interface ScrapingGateway {
  scrape(request: WebScrapingInput & { householdId: string }, signal?: AbortSignal): Promise<RawStatementItem[]>;
}

const CATEGORY_BY_PROVIDER: Record<ScrapingProviderId, string> = {
  edenor: 'luz',
  edesur: 'luz',
  aysa: 'agua',
  metrogas: 'gas',
  naturgy: 'gas',
  telecentro: 'internet',
  personal: 'internet',
};

export class WebScrapingAdapter extends BaseAutomatedAdapter<WebScrapingInput> {
  readonly descriptor: AdapterDescriptor = {
    id: 'scraping',
    sourceType: 'web_scraping',
    displayName: 'Portal del proveedor',
    mode: 'automated',
    capabilities: {
      requiresCredentials: true,
      requiresFile: false,
      supportsPeriodSelection: true,
      runsServerSide: true,
    },
    providers: Object.keys(CATEGORY_BY_PROVIDER),
  };

  constructor(private readonly gateway: ScrapingGateway) {
    super();
  }

  validate(input: WebScrapingInput): AdapterValidationResult {
    const errors: Record<string, string> = {};
    if (!(input.providerId in CATEGORY_BY_PROVIDER)) errors.providerId = 'Proveedor no soportado';
    if (!input.credentialRef) errors.credentialRef = 'Faltan credenciales vinculadas';
    return Object.keys(errors).length ? { ok: false, errors } : { ok: true };
  }

  protected fetchItems(input: WebScrapingInput, context: IngestionContext): Promise<RawStatementItem[]> {
    return this.gateway.scrape({ ...input, householdId: context.householdId }, context.signal);
  }

  protected override defaultCategoryHint(input: WebScrapingInput): string {
    return CATEGORY_BY_PROVIDER[input.providerId];
  }

  protected override referencePrefix(input: WebScrapingInput): string {
    return `scraping.${input.providerId}`;
  }
}
