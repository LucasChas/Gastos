import type {
  AdapterDescriptor,
  AdapterValidationResult,
  IngestionContext,
} from '../../../application/ports/ExpenseIngestionAdapter';
import { BaseAutomatedAdapter, type RawStatementItem } from './BaseAutomatedAdapter';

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
 * Strategy por emisor/proveedor: cada formato de resumen (Tarjeta Naranja,
 * Visa, factura de Edenor...) es un parser independiente y testeable.
 */
export interface StatementParser {
  readonly issuer: string;
  canParse(text: string): boolean;
  parse(text: string): RawStatementItem[];
}

export class PdfParserAdapter extends BaseAutomatedAdapter<PdfParserInput> {
  readonly descriptor: AdapterDescriptor;

  constructor(
    private readonly extractor: PdfTextExtractor,
    private readonly parsers: readonly StatementParser[],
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
      providers: parsers.map((p) => p.issuer),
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

  protected async fetchItems(input: PdfParserInput, context: IngestionContext): Promise<RawStatementItem[]> {
    const text = await this.extractor.extractText(input.fileUri, {
      password: input.password,
      signal: context.signal,
    });
    const parser = input.issuer
      ? this.parsers.find((p) => p.issuer === input.issuer)
      : this.parsers.find((p) => p.canParse(text));
    if (!parser) throw new Error('No se reconoce el formato del PDF');
    return parser.parse(text);
  }

  protected override defaultCategoryHint(): string {
    return 'tarjetas';
  }

  protected override referencePrefix(input: PdfParserInput): string {
    return `pdf.${input.issuer ?? 'auto'}`;
  }
}
