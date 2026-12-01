import type { RawStatementItem } from '../BaseAutomatedAdapter';
import type { StatementParser } from '../PdfParserAdapter';

/**
 * Parser genérico de resúmenes de tarjeta: toma el TOTAL A PAGAR y el
 * VENCIMIENTO del texto del resumen y lo registra como un único gasto
 * "Tarjeta X — resumen mensual" (categoría Tarjetas de Crédito).
 *
 * Sirve de base para parsers específicos (Naranja, Visa, Mastercard) que
 * sólo necesitan ajustar `issuer`, `signature` y, si hace falta, los patrones.
 */
export class CardStatementTotalParser implements StatementParser {
  constructor(
    readonly issuer: string,
    private readonly displayName: string,
    /** Texto que identifica al emisor dentro del PDF. */
    private readonly signature: RegExp,
    private readonly patterns = {
      total: /(?:total\s+a\s+pagar|saldo\s+actual|importe\s+a\s+pagar)\s*:?\s*\$?\s*([\d.,]+)/i,
      dueDate: /vencimiento(?:\s+actual)?\s*:?\s*(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/i,
      closingDate: /cierre(?:\s+actual)?\s*:?\s*(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/i,
    },
  ) {}

  canParse(text: string): boolean {
    return this.signature.test(text) && this.patterns.total.test(text);
  }

  parse(text: string): RawStatementItem[] {
    const total = this.patterns.total.exec(text)?.[1];
    if (!total) return [];
    const due = toISO(this.patterns.dueDate.exec(text));
    const closing = toISO(this.patterns.closingDate.exec(text));
    const reference = closing ?? due ?? 'unknown';
    return [
      {
        externalId: `statement:${reference}`,
        description: `${this.displayName} — resumen`,
        amount: total,
        date: closing ?? due ?? new Date().toISOString().slice(0, 10),
        dueDate: due,
        // El resumen se imputa al mes en que se paga (vencimiento).
        periodKey: due ? due.slice(0, 7) : null,
        categoryHint: 'tarjetas',
        status: 'pending',
      },
    ];
  }
}

function toISO(match: RegExpExecArray | null): string | null {
  if (!match) return null;
  const [, d, m, y] = match;
  const year = y.length === 2 ? `20${y}` : y;
  return `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

/** Ejemplo de parser concreto. Ajustar la firma tras validar con resúmenes reales. */
export const naranjaStatementParser = new CardStatementTotalParser('naranja', 'Tarjeta Naranja', /naranja/i);
