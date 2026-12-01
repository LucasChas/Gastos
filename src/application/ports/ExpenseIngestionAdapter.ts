/**
 * PATRÓN ADAPTER — Puerto de ingesta de gastos.
 *
 * El caso de uso `IngestExpenses` sólo conoce esta interfaz. Cada origen de
 * datos (formulario manual, scraping del portal de la distribuidora, API de un
 * banco, PDF del resumen de la Tarjeta Naranja...) se "enchufa" implementando
 * `ExpenseIngestionAdapter<TInput>` y registrándose en el `AdapterRegistry`.
 *
 * Contrato:
 *  1. `validate(input)`  → valida la entrada propia del adaptador (sin I/O).
 *  2. `extract(input)`   → obtiene/parsea los datos y los traduce al idioma
 *                          común del dominio: `ExpenseDraft[]`.
 *  El adaptador NUNCA persiste: la deduplicación, la resolución de categorías
 *  y el guardado los hace el caso de uso, igual para todos los orígenes.
 */
import type { ExpenseDraft, ExpenseSourceType } from '../../domain/entities/Expense';
import type { Period } from '../../domain/value-objects/Period';

export type AdapterMode =
  /** El usuario provee los datos (formulario). */
  | 'interactive'
  /** El adaptador obtiene los datos de un sistema externo. */
  | 'automated';

export interface AdapterCapabilities {
  /** Necesita credenciales del usuario en el sistema externo (guardadas en Supabase Vault). */
  requiresCredentials: boolean;
  /** Necesita un archivo (PDF, imagen, CSV). */
  requiresFile: boolean;
  /** Permite pedir un período específico (ej. "traer el resumen de noviembre"). */
  supportsPeriodSelection: boolean;
  /** Debe ejecutarse del lado servidor (Edge Function) por CORS, secretos o carga. */
  runsServerSide: boolean;
}

export interface AdapterDescriptor {
  /** Id único y estable, ej. 'manual', 'pdf.naranja', 'scraping.edenor'. */
  id: string;
  sourceType: ExpenseSourceType;
  displayName: string;
  mode: AdapterMode;
  capabilities: AdapterCapabilities;
  /** Proveedores soportados (para adaptadores multi-proveedor). */
  providers?: readonly string[];
}

export interface IngestionContext {
  householdId: string;
  /** Período objetivo, si aplica. */
  period?: Period;
  userId?: string | null;
  signal?: AbortSignal;
}

export type AdapterValidationResult =
  | { ok: true }
  | { ok: false; errors: Record<string, string> };

export interface IngestionWarning {
  code: string;
  message: string;
  /** Índice del draft afectado, si aplica. */
  draftIndex?: number;
}

export interface IngestionResult {
  drafts: ExpenseDraft[];
  warnings: IngestionWarning[];
  /** Información del origen útil para auditoría (ej. nro. de resumen). */
  metadata?: Record<string, unknown>;
}

export interface ExpenseIngestionAdapter<TInput = unknown> {
  readonly descriptor: AdapterDescriptor;
  validate(input: TInput): AdapterValidationResult;
  extract(input: TInput, context: IngestionContext): Promise<IngestionResult>;
}

/** Error estándar para conectores aún no implementados. */
export class AdapterNotImplementedError extends Error {
  constructor(adapterId: string) {
    super(`El conector "${adapterId}" todavía no está disponible.`);
    this.name = 'AdapterNotImplementedError';
  }
}
