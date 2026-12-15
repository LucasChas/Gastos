import type { Period } from '../value-objects/Period';

/** IPC mensual: período 'YYYY-MM' → nivel del índice. */
export type PriceIndex = ReadonlyMap<string, number>;

/** Último mes con dato del índice. */
export function latestIndexPeriod(index: PriceIndex): string | null {
  let latest: string | null = null;
  for (const key of index.keys()) if (!latest || key > latest) latest = key;
  return latest;
}

/**
 * Valor del índice para un mes; si todavía no se publicó (el INDEC lo hace a
 * mitad del mes siguiente), usa el último disponible anterior.
 */
export function indexFor(index: PriceIndex, period: Period): number | null {
  if (index.has(period.key)) return index.get(period.key)!;
  let best: string | null = null;
  for (const key of index.keys()) if (key <= period.key && (!best || key > best)) best = key;
  return best ? index.get(best)! : null;
}

/**
 * Factor para llevar pesos de un mes a "pesos de hoy" (el último IPC publicado).
 * null si no hay dato para ese mes.
 */
export function toTodayFactor(index: PriceIndex, period: Period): number | null {
  const latest = latestIndexPeriod(index);
  const from = indexFor(index, period);
  if (!latest || !from) return null;
  return index.get(latest)! / from;
}
