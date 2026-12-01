/**
 * Datos de ejemplo para el modo demo: 7 meses de historia de un hogar,
 * con inflación mensual y algunos picos para que las alertas tengan sentido.
 */
import type { Category } from '../../domain/entities/Category';
import type { Expense } from '../../domain/entities/Expense';
import type { Household } from '../../domain/entities/Household';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import type { RecurringTemplate } from '../../domain/entities/RecurringTemplate';
import { Period } from '../../domain/value-objects/Period';

export const DEMO_HOUSEHOLD: Household = {
  id: 'demo-household',
  name: 'Casa (demo)',
  currency: 'ARS',
  inviteCode: 'DEMO0000',
};

const cat = (
  id: string, slug: string, name: string, icon: string, color: string,
  sortOrder: number, parentId: string | null = null, kind: Category['kind'] = 'variable',
): Category => ({ id, householdId: null, parentId, slug, name, kind, icon, color, sortOrder });

/** Espejo de supabase/seed.sql (mismos ids y colores). */
export const BASE_CATEGORIES: Category[] = [
  cat('10000000-0000-0000-0000-000000000001', 'servicios', 'Servicios', 'zap', '#257DE0', 10, null, 'fixed'),
  cat('10000000-0000-0000-0000-000000000002', 'supermercado', 'Supermercado / Almacén', 'shopping-cart', '#F47230', 20),
  cat('10000000-0000-0000-0000-000000000003', 'tarjetas', 'Tarjetas de Crédito', 'credit-card', '#00B894', 30),
  cat('10000000-0000-0000-0000-000000000004', 'impuestos', 'Impuestos / Tasas', 'file-text', '#F2A600', 40, null, 'fixed'),
  cat('10000000-0000-0000-0000-000000000005', 'hogar', 'Hogar / Mantenimiento', 'tool', '#EE7FAC', 50),
  cat('10000000-0000-0000-0000-000000000006', 'varios', 'Varios', 'package', '#008A17', 60),
  cat('10000000-0000-0000-0000-000000000011', 'luz', 'Luz', 'zap', '#257DE0', 11, '10000000-0000-0000-0000-000000000001', 'fixed'),
  cat('10000000-0000-0000-0000-000000000012', 'agua', 'Agua', 'droplet', '#257DE0', 12, '10000000-0000-0000-0000-000000000001', 'fixed'),
  cat('10000000-0000-0000-0000-000000000013', 'gas', 'Gas', 'wind', '#257DE0', 13, '10000000-0000-0000-0000-000000000001', 'fixed'),
  cat('10000000-0000-0000-0000-000000000014', 'internet', 'Internet', 'wifi', '#257DE0', 14, '10000000-0000-0000-0000-000000000001', 'fixed'),
];

const C = Object.fromEntries(BASE_CATEGORIES.map((c) => [c.slug, c.id])) as Record<string, string>;

export const DEMO_PAYMENT_METHODS: PaymentMethod[] = [
  { id: 'pm-cash', householdId: DEMO_HOUSEHOLD.id, name: 'Efectivo', type: 'cash', issuer: null, lastFour: null, closingDay: null, dueDay: null, isActive: true },
  { id: 'pm-debit', householdId: DEMO_HOUSEHOLD.id, name: 'Débito', type: 'debit', issuer: null, lastFour: null, closingDay: null, dueDay: null, isActive: true },
  { id: 'pm-naranja', householdId: DEMO_HOUSEHOLD.id, name: 'Tarjeta Naranja', type: 'credit_card', issuer: 'Naranja X', lastFour: null, closingDay: 25, dueDay: 10, isActive: true },
];

interface Spec {
  concept: string;
  category: string;
  base: number;
  day: number;
  method: string;
  template?: string;
  /** Multiplicador por "meses atrás" (0 = actual). Simula picos. */
  spike?: Partial<Record<number, number>>;
}

const SPECS: Spec[] = [
  { concept: 'Luz - Edenor', category: 'luz', base: 38000, day: 8, method: 'pm-debit', template: 'tpl-luz', spike: { 0: 1.35, 5: 1.2 } },
  { concept: 'Agua - AySA', category: 'agua', base: 14500, day: 12, method: 'pm-debit', template: 'tpl-agua' },
  { concept: 'Gas - Metrogas', category: 'gas', base: 22000, day: 15, method: 'pm-debit', template: 'tpl-gas', spike: { 4: 1.6, 3: 1.8, 2: 1.4 } },
  { concept: 'Internet - Telecentro', category: 'internet', base: 27000, day: 10, method: 'pm-debit', template: 'tpl-internet', spike: { 0: 1.18 } },
  { concept: 'Supermercado', category: 'supermercado', base: 310000, day: 5, method: 'pm-naranja', spike: { 1: 0.92, 0: 1.07 } },
  { concept: 'Verdulería', category: 'supermercado', base: 48000, day: 18, method: 'pm-cash' },
  { concept: 'Tarjeta Naranja - resumen', category: 'tarjetas', base: 185000, day: 10, method: 'pm-debit', spike: { 0: 1.22 } },
  { concept: 'ABL', category: 'impuestos', base: 21000, day: 20, method: 'pm-debit', template: 'tpl-abl' },
  { concept: 'Ferretería', category: 'hogar', base: 26000, day: 22, method: 'pm-cash', spike: { 0: 0.5, 2: 2.1 } },
  { concept: 'Farmacia', category: 'varios', base: 32000, day: 14, method: 'pm-naranja' },
];

const MONTHLY_INFLATION = 0.025;

export function buildDemoTemplates(today = Period.current()): RecurringTemplate[] {
  return SPECS.filter((s) => s.template).map((s) => ({
    id: s.template!,
    householdId: DEMO_HOUSEHOLD.id,
    concept: s.concept,
    categoryId: C[s.category],
    paymentMethodId: s.method,
    estimatedAmount: s.base,
    useLastAmount: true,
    dueDay: s.day,
    startPeriod: today.addMonths(-6),
    endPeriod: null,
    isActive: true,
    notes: null,
    preferredSource: 'manual',
  }));
}

export function buildDemoExpenses(today = Period.current()): Expense[] {
  const out: Expense[] = [];
  for (let monthsAgo = 6; monthsAgo >= 0; monthsAgo--) {
    const period = today.addMonths(-monthsAgo);
    const inflation = Math.pow(1 + MONTHLY_INFLATION, 6 - monthsAgo);
    SPECS.forEach((s, i) => {
      const amount = Math.round((s.base * inflation * (s.spike?.[monthsAgo] ?? 1)) / 10) * 10;
      const date = `${period.key}-${String(s.day).padStart(2, '0')}`;
      // En el mes actual, la mitad de los gastos siguen pendientes.
      const paid = monthsAgo > 0 || i % 2 === 0;
      const iso = `${date}T12:00:00.000Z`;
      out.push({
        id: `demo-${period.key}-${i}`,
        householdId: DEMO_HOUSEHOLD.id,
        concept: s.concept,
        categoryId: C[s.category],
        paymentMethodId: s.method,
        recurringTemplateId: s.template ?? null,
        amount,
        currency: 'ARS',
        expenseDate: date,
        period,
        dueDate: null,
        status: paid ? 'paid' : 'pending',
        paidAt: paid ? iso : null,
        notes: null,
        sourceType: s.template ? 'recurring' : 'manual',
        externalReferenceId: s.template ? `tpl:${s.template}:${period.key}` : null,
        isEstimated: false,
        createdAt: iso,
        updatedAt: iso,
      });
    });
  }
  return out;
}
