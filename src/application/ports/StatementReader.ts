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
}

/** Renglón del detalle de un resumen de tarjeta (un consumo, una cuota, un cargo). */
export interface StatementDetail {
  /** 'YYYY-MM-DD' */
  date: string | null;
  description: string;
  /** En pesos (dólares convertidos con la cotización del resumen). */
  amount: number;
  usdAmount: number | null;
  installment: string | null;
  /** "Titular", "Adicional (Ana)", "Cargos de la tarjeta" */
  group: string;
  notes: string | null;
  /** Comisión, IVA, sellos: no son compras (no se buscan cargadas a mano). */
  isCardCharge?: boolean;
}

/** Cuánto se puede pagar del resumen (lo que ofrece el PDF). */
export interface PaymentOption {
  id: 'total' | 'plan_z_3' | 'plan_z_2' | 'minimum';
  label: string;
  /** Pesos a pagar sin contar los dólares. */
  amount: number;
  /** true si a `amount` hay que sumarle los dólares del resumen. */
  plusUsd: boolean;
  /** "y 2 cuotas de $195.976,26" */
  detail: string | null;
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
  /** Gastos a cargar: una factura = 1; un resumen de tarjeta = 1 por lo que se paga. */
  items: StatementItem[];
  /** Detalle de un resumen de tarjeta (no son gastos). */
  details?: StatementDetail[];
  /** Opciones de pago de un resumen de tarjeta (la primera es el total). */
  paymentOptions?: PaymentOption[];
  /** Cotización del dólar que usa el resumen. */
  usdRate?: number | null;
  /** Avisos para mostrar (ej. la suma no coincide con el total). */
  warnings: string[];
}

/** Lee un PDF y devuelve lo que contiene. */
export interface StatementReader {
  read(input: { fileUri: string }): Promise<ParsedStatement>;
}
