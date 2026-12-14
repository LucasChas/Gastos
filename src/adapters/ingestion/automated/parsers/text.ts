/**
 * Utilidades para leer el texto que devuelve la extracción de PDF
 * (líneas con columnas separadas por espacios, ver supabase/functions/_shared/pdfLayout.ts).
 */
import { round2 } from '../../../../domain/services/ExpenseAnalytics';
import { parseAmount } from '../../../../domain/value-objects/parseAmount';

const MONTHS: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7,
  agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};

const pad = (n: number | string) => String(n).padStart(2, '0');

/** "13/11/2026" o "10/12/26" → "2026-11-13". */
export function dmyToISO(value: string | undefined | null): string | null {
  const m = value ? /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(value.trim()) : null;
  if (!m) return null;
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${year}-${pad(m[2])}-${pad(m[1])}`;
}

/** Primer grupo capturado de `re`, o null. */
export function capture(text: string, re: RegExp, group = 1): string | null {
  return re.exec(text)?.[group]?.trim() ?? null;
}

/** Monto de la primera captura de `re` (formato argentino). */
export function amountOf(text: string, re: RegExp, group = 1): number | null {
  return parseAmount(capture(text, re, group));
}

/** Fecha dd/mm/aaaa de la primera captura de `re`. */
export function dateOf(text: string, re: RegExp, group = 1): string | null {
  return dmyToISO(capture(text, re, group));
}

/**
 * Fecha escrita en castellano después de una etiqueta, aunque el PDF la parta en
 * dos líneas con otra columna en el medio: "Fecha límite de pago: jueves, 23 de
 * julio de" … "2026".
 */
export function spanishDateAfter(text: string, label: RegExp): string | null {
  const start = label.exec(text);
  if (!start) return null;
  const tail = text.slice(start.index + start[0].length, start.index + start[0].length + 400);
  const m = /(\d{1,2})\s+de\s+([a-záéíóú]+)[\s\S]*?\b(20\d{2})\b/i.exec(tail);
  if (!m) return null;
  const month = MONTHS[m[2].toLowerCase()];
  return month ? `${m[3]}-${pad(month)}-${pad(m[1])}` : null;
}

export const sum = (values: number[]) => round2(values.reduce((a, b) => a + b, 0));

/** Mensaje uniforme cuando el PDF parece del proveedor pero cambió el formato. */
export function formatChanged(provider: string, missing: string): Error {
  return new Error(
    `Parece un PDF de ${provider}, pero no encuentro ${missing}. Puede que hayan cambiado el formato: cargalo a mano.`,
  );
}

/** "$ 1.234,50" para mensajes y notas (sin depender de la capa de presentación). */
export function pesos(value: number): string {
  const [int, dec] = Math.abs(value).toFixed(2).split('.');
  return `${value < 0 ? '-' : ''}$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`;
}
