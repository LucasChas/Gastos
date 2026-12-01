const formatters = new Map<string, Intl.NumberFormat>();

function formatter(currency: string, decimals: number) {
  const key = `${currency}:${decimals}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatters.set(key, f);
  }
  return f;
}

/** $ 38.500 / $ 38.500,10 */
export function formatMoney(amount: number, currency = 'ARS'): string {
  return formatter(currency, Number.isInteger(amount) ? 0 : 2).format(amount);
}

/** $ 1,2 M / $ 380 k — para ejes de gráficos. */
export function formatCompactMoney(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1).replace('.', ',')} M`;
  if (abs >= 1_000) return `$${Math.round(amount / 1_000)} k`;
  return `$${Math.round(amount)}`;
}

/** +12 % / −5 % (con signo menos tipográfico). */
export function formatPct(pct: number, decimals = 0): string {
  const value = Math.abs(pct).toFixed(decimals).replace('.', ',');
  if (pct > 0) return `+${value} %`;
  if (pct < 0) return `−${value} %`;
  return `0 %`;
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatShortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}
