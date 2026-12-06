/**
 * Puerto de lectura de facturas y resúmenes en PDF. Lo implementa
 * PdfParserAdapter (extracción en Edge Function + parser por proveedor).
 */

/** Ítem leído de un PDF, con lo que la pantalla de importación necesita para revisarlo. */
export interface StatementItem {
  /** Id estable en el origen: "naranja:<resumen>:<cupón>", "epec:<factura>". */
  externalId: string;
  description: string;
  amount: number | string;
  /** 'YYYY-MM-DD' */
  date: string;
  dueDate?: string | null;
  /** 'YYYY-MM' — mes al que imputa. */
  periodKey?: string | null;
  categoryHint?: string;
  status?: 'paid' | 'pending';
  paidDate?: string | null;
  notes?: string | null;
  /** true si el monto puede cambiar (ej. consumo en dólares). */
  isEstimated?: boolean;
  raw?: unknown;
  /**
   * Palabras que identifican el gasto fijo equivalente ("epec", "luz"): sirven para
   * completar el gasto pre-cargado del mes y para heredar la categoría que usa el hogar.
   */
  matchKeywords?: string[];
  /** Si viene, el ítem se muestra destildado con este motivo. */
  skipReason?: string;
  /** Se paga con la tarjeta del resumen (lo resuelve la importación al medio de pago). */
  paidWithCard?: boolean;
}

/** Resultado de leer un PDF: qué es, de quién, y los gastos que contiene. */
export interface ParsedStatement {
  issuer: string;
  /** "Luz EPEC", "Resumen Tarjeta Naranja" */
  title: string;
  /** bill = una factura (un gasto); card_statement = resumen con muchos consumos. */
  kind: 'bill' | 'card_statement';
  /** Nro. de factura o de resumen. */
  reference: string;
  /** 'YYYY-MM-DD' */
  dueDate: string | null;
  /** Total en pesos que figura en el PDF. */
  total: number;
  /** Total en dólares (resúmenes de tarjeta). */
  totalUsd?: number;
  items: StatementItem[];
  /** Avisos para mostrar (ej. la suma no coincide con el total). */
  warnings: string[];
}

/** Lee un PDF y devuelve lo que contiene. */
export interface StatementReader {
  read(input: { fileUri: string }): Promise<ParsedStatement>;
}
