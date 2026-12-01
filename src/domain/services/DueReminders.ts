/**
 * Vencimientos y recordatorios. Lógica pura (sin I/O ni APIs de plataforma):
 * decide QUÉ avisar y CUÁNDO; la infraestructura sólo programa lo que esto devuelve.
 */
import type { Expense } from '../entities/Expense';

export interface ReminderPrefs {
  enabled: boolean;
  /** Aviso el día anterior al vencimiento. */
  dayBefore: boolean;
  /** Aviso el mismo día del vencimiento. */
  sameDay: boolean;
  /** Hora local del aviso (0-23). */
  hour: number;
  minute: number;
}

export const DEFAULT_REMINDER_PREFS: ReminderPrefs = {
  enabled: true,
  dayBefore: true,
  sameDay: true,
  hour: 9,
  minute: 0,
};

export type ReminderKind = 'day_before' | 'same_day';

export interface DueReminder {
  /** Identificador estable: permite reprogramar sin duplicar. */
  id: string;
  expenseId: string;
  kind: ReminderKind;
  fireAt: Date;
  title: string;
  body: string;
}

/** Máximo de avisos a programar (iOS admite 64 notificaciones locales pendientes). */
export const MAX_SCHEDULED_REMINDERS = 60;

/** 'YYYY-MM-DD' → fecha local a las 00:00. */
export function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toLocalISO(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Días calendario de `from` a `to` (negativo si `to` ya pasó). */
export function daysBetween(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86_400_000);
}

export type DueStatus = 'overdue' | 'today' | 'tomorrow' | 'soon' | 'later';

export function dueStatus(dueISO: string, today: Date): { status: DueStatus; days: number } {
  const days = daysBetween(today, parseLocalDate(dueISO));
  const status: DueStatus = days < 0 ? 'overdue' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : days <= 7 ? 'soon' : 'later';
  return { status, days };
}

/** Texto corto del estado: "Vencido hace 2 días", "Vence hoy", "Vence en 5 días". */
export function dueLabel(dueISO: string, today: Date): string {
  const { status, days } = dueStatus(dueISO, today);
  switch (status) {
    case 'overdue':
      return days === -1 ? 'Venció ayer' : `Vencido hace ${-days} días`;
    case 'today':
      return 'Vence hoy';
    case 'tomorrow':
      return 'Vence mañana';
    default:
      return `Vence en ${days} días`;
  }
}

/**
 * Próxima fecha de vencimiento para un día del mes (ej. día de vencimiento de
 * una tarjeta), a partir de `fromISO`. Ajusta meses cortos (31 → 30/28).
 */
export function nextDueDateForDay(dueDay: number, fromISO: string): string {
  const from = parseLocalDate(fromISO);
  for (let offset = 0; offset < 2; offset++) {
    const year = from.getFullYear();
    const month = from.getMonth() + offset;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const candidate = new Date(year, month, Math.min(dueDay, lastDay));
    if (daysBetween(from, candidate) >= 0) return toLocalISO(candidate);
  }
  return fromISO;
}

/**
 * Recordatorios a programar: gastos pendientes con vencimiento, un aviso el día
 * anterior y otro el mismo día (según preferencias), sólo los que todavía no pasaron.
 */
export function buildDueReminders(
  expenses: readonly Expense[],
  now: Date,
  prefs: ReminderPrefs,
  formatAmount: (amount: number, currency: string) => string,
): DueReminder[] {
  if (!prefs.enabled || (!prefs.dayBefore && !prefs.sameDay)) return [];

  const reminders: DueReminder[] = [];
  for (const e of expenses) {
    if (e.status !== 'pending' || !e.dueDate) continue;
    const due = parseLocalDate(e.dueDate);
    const amount = formatAmount(e.amount, e.currency);
    const kinds: { kind: ReminderKind; offset: number; title: string }[] = [];
    if (prefs.dayBefore) kinds.push({ kind: 'day_before', offset: -1, title: `Mañana vence: ${e.concept}` });
    if (prefs.sameDay) kinds.push({ kind: 'same_day', offset: 0, title: `Hoy vence: ${e.concept}` });

    for (const k of kinds) {
      const fireAt = new Date(due.getFullYear(), due.getMonth(), due.getDate() + k.offset, prefs.hour, prefs.minute);
      if (fireAt.getTime() <= now.getTime()) continue;
      reminders.push({
        id: `due-${e.id}-${k.kind}`,
        expenseId: e.id,
        kind: k.kind,
        fireAt,
        title: k.title,
        body: `${e.isEstimated ? '≈ ' : ''}${amount} · Todavía figura como pendiente de pago.`,
      });
    }
  }

  return reminders.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime()).slice(0, MAX_SCHEDULED_REMINDERS);
}
