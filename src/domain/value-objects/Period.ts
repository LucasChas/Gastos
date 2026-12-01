/**
 * Período contable mensual (año + mes). Inmutable.
 * Es la unidad de agregación de toda la app: el dashboard, las comparativas
 * y la generación de gastos recurrentes trabajan por Period.
 */
const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
] as const;

export class Period {
  private constructor(
    readonly year: number,
    /** 1..12 */
    readonly month: number,
  ) {}

  static of(year: number, month: number): Period {
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
      throw new Error(`Período inválido: ${year}-${month}`);
    }
    return new Period(year, month);
  }

  static fromDate(date: Date): Period {
    return Period.of(date.getFullYear(), date.getMonth() + 1);
  }

  /** Acepta 'YYYY-MM' o 'YYYY-MM-DD'. */
  static parse(value: string): Period {
    const match = /^(\d{4})-(\d{2})/.exec(value);
    if (!match) throw new Error(`Período inválido: ${value}`);
    return Period.of(Number(match[1]), Number(match[2]));
  }

  static current(): Period {
    return Period.fromDate(new Date());
  }

  addMonths(delta: number): Period {
    const index = this.year * 12 + (this.month - 1) + delta;
    return Period.of(Math.floor(index / 12), (index % 12) + 1);
  }

  previous(): Period {
    return this.addMonths(-1);
  }

  next(): Period {
    return this.addMonths(1);
  }

  /** Los `count` períodos anteriores a este (sin incluirlo), del más viejo al más nuevo. */
  precedingPeriods(count: number): Period[] {
    return Array.from({ length: count }, (_, i) => this.addMonths(i - count));
  }

  /** Los últimos `count` períodos incluyendo este, del más viejo al más nuevo. */
  lastPeriods(count: number): Period[] {
    return Array.from({ length: count }, (_, i) => this.addMonths(i - count + 1));
  }

  compare(other: Period): number {
    return this.year * 12 + this.month - (other.year * 12 + other.month);
  }

  equals(other: Period): boolean {
    return this.compare(other) === 0;
  }

  /** 'YYYY-MM' */
  get key(): string {
    return `${this.year}-${String(this.month).padStart(2, '0')}`;
  }

  /** 'YYYY-MM-01' (formato de la columna `period` en PostgreSQL). */
  toISODate(): string {
    return `${this.key}-01`;
  }

  /** Último día del mes en formato 'YYYY-MM-DD'. */
  lastDayISO(): string {
    const lastDay = new Date(this.year, this.month, 0).getDate();
    return `${this.key}-${String(lastDay).padStart(2, '0')}`;
  }

  get label(): string {
    return `${MONTH_NAMES[this.month - 1]} ${this.year}`;
  }

  get shortLabel(): string {
    return `${MONTH_NAMES[this.month - 1].slice(0, 3)} ${String(this.year).slice(2)}`;
  }

  toString(): string {
    return this.key;
  }
}
