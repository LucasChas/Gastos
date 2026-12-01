/**
 * Parsea montos en formato argentino o internacional:
 *   "12.345,67" → 12345.67   "$ 1.500" → 1500   "1500.5" → 1500.5   "-3,2" → -3.2
 * Compartido por el formulario manual y por parsers de PDF / scraping.
 */
export function parseAmount(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;

  let s = value.replace(/[^\d.,-]/g, '');
  if (!s || !/\d/.test(s)) return null;

  const negative = s.startsWith('-');
  s = s.replace(/-/g, '');

  if (s.includes(',')) {
    // Coma = decimal, puntos = miles.
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    const dots = s.split('.').length - 1;
    if (dots > 1 || /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  }

  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}
