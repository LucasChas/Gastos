import type {
  AdapterDescriptor,
  AdapterValidationResult,
  IngestionContext,
} from '../../../application/ports/ExpenseIngestionAdapter';
import type {
  ParsedStatement,
  PaymentOption,
  StatementDetail,
  StatementItem,
} from '../../../application/ports/StatementReader';
import { BaseAutomatedAdapter, type RawStatementItem } from './BaseAutomatedAdapter';

export type { ParsedStatement, PaymentOption, StatementDetail, StatementItem };

export interface PdfParserInput {
  /** URI local (expo-document-picker) o path en Supabase Storage. */
  fileUri: string;
  /** Emisor esperado; si se omite se autodetecta con `canParse`. */
  issuer?: string;
  password?: string;
}

/** Puerto: extracción de texto del PDF (pdf.js en Edge Function, OCR, etc.). */
export interface PdfTextExtractor {
  extractText(fileUri: string, options?: { password?: string; signal?: AbortSignal }): Promise<string>;
}

/**
 * Strategy por emisor/proveedor: cada formato (resumen de Tarjeta Naranja,
 * factura de EPEC...) es un parser independiente y testeable.
 */
export interface StatementParser {
  readonly issuer: string;
  /** Nombre para mostrar ("Tarjeta Naranja"). */
  readonly displayName: string;
  canParse(text: string): boolean;
  /** Lanza un Error con mensaje en castellano si el formato cambió y no se puede leer completo. */
  parse(text: string): ParsedStatement;
}

export class UnknownPdfError extends Error {
  constructor(readonly known: string[]) {
    super(`No reconozco este PDF. Por ahora sé leer: ${known.join(', ')}.`);
    this.name = 'UnknownPdfError';
  }
}

/** Elige el parser que reconoce el texto y lo interpreta. */
export function parseStatementText(text: string, parsers: readonly StatementParser[], issuer?: string): ParsedStatement {
  const parser = issuer ? parsers.find((p) => p.issuer === issuer) : parsers.find((p) => p.canParse(text));
  if (!parser) throw new UnknownPdfError(parsers.map((p) => p.displayName));
  return parser.parse(text);
}

export class PdfParserAdapter extends BaseAutomatedAdapter<PdfParserInput> {
  readonly descriptor: AdapterDescriptor;

  constructor(
    private readonly extractor: PdfTextExtractor,
    readonly parsers: readonly StatementParser[],
  ) {
    super();
    this.descriptor = {
      id: 'pdf',
      sourceType: 'pdf_parser',
      displayName: 'Resumen / factura en PDF',
      mode: 'automated',
      capabilities: {
        requiresCredentials: false,
        requiresFile: true,
        supportsPeriodSelection: false,
        runsServerSide: false,
      },
      providers: parsers.map((p) => p.displayName),
    };
  }

  validate(input: PdfParserInput): AdapterValidationResult {
    const errors: Record<string, string> = {};
    if (!input.fileUri) errors.fileUri = 'Seleccioná un archivo PDF';
    if (input.issuer && !this.parsers.some((p) => p.issuer === input.issuer)) {
      errors.issuer = `No hay parser para "${input.issuer}"`;
    }
    return Object.keys(errors).length ? { ok: false, errors } : { ok: true };
  }

  /** Lee el PDF sin guardar nada (para la pantalla de revisión). */
  async read(input: PdfParserInput, signal?: AbortSignal): Promise<ParsedStatement> {
    const text = await this.extractor.extractText(input.fileUri, { password: input.password, signal });
    return parseStatementText(text, this.parsers, input.issuer);
  }

  protected async fetchItems(input: PdfParserInput, context: IngestionContext): Promise<RawStatementItem[]> {
    const parsed = await this.read(input, context.signal);
    return parsed.items;
  }

  protected override referencePrefix(): string {
    return 'pdf';
  }
}
