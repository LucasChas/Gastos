import { describe, expect, it } from 'vitest';
import { ManageCatalog } from '../application/use-cases/ManageCatalog';
import { ManageExpense } from '../application/use-cases/ManageExpense';
import { expandCategoryIds, matchesText, SearchExpenses } from '../application/use-cases/SearchExpenses';
import type { Category } from '../domain/entities/Category';
import type { Expense } from '../domain/entities/Expense';
import { memberLabel, type HouseholdMember } from '../domain/entities/Household';
import type { PaymentMethod } from '../domain/entities/PaymentMethod';
import { templateState, type RecurringTemplate } from '../domain/entities/RecurringTemplate';
import { ValidationError } from '../domain/errors';
import { Period } from '../domain/value-objects/Period';
import {
  InMemoryCategoryRepository,
  InMemoryExpenseRepository,
  InMemoryHouseholdRepository,
  InMemoryPaymentMethodRepository,
  InMemoryRecurringTemplateRepository,
} from '../infrastructure/memory/InMemoryRepositories';
import { BASE_CATEGORIES, DEMO_HOUSEHOLD } from '../infrastructure/memory/demoData';

const H = 'h1';
const SERVICIOS = '10000000-0000-0000-0000-000000000001';
const LUZ = '10000000-0000-0000-0000-000000000011';
const SUPER = '10000000-0000-0000-0000-000000000002';

let n = 0;
function exp(p: Partial<Omit<Expense, "period">> & { concept: string; categoryId: string; period: string }): Expense {
  const period = Period.parse(p.period);
  return {
    id: `e${n++}`, householdId: H, paymentMethodId: null, recurringTemplateId: null, amount: 1000, currency: 'ARS',
    expenseDate: period.toISODate(), dueDate: null, status: 'pending', paidAt: null, notes: null,
    sourceType: 'manual', externalReferenceId: null, isEstimated: false, createdAt: '', updatedAt: '',
    ...p, period,
  } as Expense;
}

const methods: PaymentMethod[] = [
  { id: 'pm-naranja', householdId: H, name: 'Naranja', type: 'credit_card', issuer: null, lastFour: null, closingDay: null, dueDay: 10, isActive: true },
  { id: 'pm-cash', householdId: H, name: 'Efectivo', type: 'cash', issuer: null, lastFour: null, closingDay: null, dueDay: null, isActive: true },
];

function searchSetup() {
  const expenses = new InMemoryExpenseRepository([
    exp({ concept: 'Luz - Edenor', categoryId: LUZ, period: '2026-12', status: 'pending', notes: 'factura bimestral' }),
    exp({ concept: 'Luz - Edenor', categoryId: LUZ, period: '2026-10', status: 'paid', amount: 800 }),
    exp({ concept: 'Electricista', categoryId: SUPER, period: '2026-12', paymentMethodId: 'pm-cash' }),
    exp({ concept: 'Súper Coto', categoryId: SUPER, period: '2026-12', status: 'paid', paymentMethodId: 'pm-naranja', amount: 5000 }),
  ]);
  const search = new SearchExpenses(expenses, new InMemoryCategoryRepository([...BASE_CATEGORIES]), new InMemoryPaymentMethodRepository([...methods]));
  return { expenses, search };
}

describe('buscador', () => {
  it('texto sin mayúsculas ni acentos, en concepto y notas', () => {
    expect(matchesText({ concept: 'Súper Coto', notes: null }, 'super')).toBe(true);
    expect(matchesText({ concept: 'Luz', notes: 'Factura BIMESTRAL' }, 'bimestral')).toBe(true);
    expect(matchesText({ concept: 'Luz - Edenor', notes: null }, 'edenor luz')).toBe(true);
    expect(matchesText({ concept: 'Luz', notes: null }, 'gas')).toBe(false);
  });

  it('una categoría principal incluye sus subcategorías', () => {
    expect(expandCategoryIds([SERVICIOS], BASE_CATEGORIES).sort()).toEqual(
      BASE_CATEGORIES.filter((c) => c.id === SERVICIOS || c.parentId === SERVICIOS).map((c) => c.id).sort(),
    );
  });

  it('mes elegido vs. todo el historial', async () => {
    const { search } = searchSetup();
    expect((await search.execute(H, { text: 'luz', period: Period.parse('2026-12') })).items).toHaveLength(1);
    const all = await search.execute(H, { text: 'luz', period: null });
    expect(all.items).toHaveLength(2);
    expect(all.total).toBe(1800);
  });

  it('filtra por categoría principal, estado y medio de pago', async () => {
    const { search } = searchSetup();
    const servicios = await search.execute(H, { categoryIds: [SERVICIOS] });
    expect(servicios.items.map((i) => i.expense.concept)).toEqual(['Luz - Edenor', 'Luz - Edenor']);
    const pendientes = await search.execute(H, { status: 'pending' });
    expect(pendientes.items).toHaveLength(2);
    expect(pendientes.paid).toBe(0);
    const naranja = await search.execute(H, { paymentMethodIds: ['pm-naranja'] });
    expect(naranja.items.map((i) => i.expense.concept)).toEqual(['Súper Coto']);
    expect(naranja.items[0].paymentMethod?.name).toBe('Naranja');
  });

  it('no encuentra gastos eliminados', async () => {
    const { search, expenses } = searchSetup();
    const [first] = (await search.execute(H, { text: 'electricista' })).items;
    await expenses.softDelete(first.expense.id);
    expect((await search.execute(H, { text: 'electricista' })).items).toHaveLength(0);
  });
});

describe('gastos eliminados', () => {
  it('registra quién lo eliminó y se puede restaurar', async () => {
    const repo = new InMemoryExpenseRepository([exp({ id: 'x', concept: 'Farmacia', categoryId: SUPER, period: '2026-12' })], 'mama');
    const manage = new ManageExpense(repo);
    await manage.delete('x');
    const [deleted] = await manage.listDeleted(H);
    expect(deleted.deletedBy).toBe('mama');
    expect(deleted.deletedAt).toBeTruthy();
    expect(await repo.findById('x')).toBeNull();

    const restored = await manage.restore('x');
    expect(restored.deletedAt).toBeNull();
    expect(restored.deletedBy).toBeNull();
    expect(await manage.listDeleted(H)).toHaveLength(0);
  });

  it('nombres de quién lo hizo', () => {
    const members: HouseholdMember[] = [
      { userId: 'u1', displayName: 'Lucas', role: 'owner', joinedAt: '', isMe: true },
      { userId: 'u2', displayName: 'Mamá', role: 'member', joinedAt: '', isMe: false },
    ];
    expect(memberLabel('u2', members)).toBe('Mamá');
    expect(memberLabel('u1', members)).toBe('Lucas (vos)');
    expect(memberLabel('u9', members)).toBe('un ex miembro');
    expect(memberLabel(null, members)).toBe('sin registro');
  });
});

describe('catálogo', () => {
  function catalogSetup() {
    const categories = new InMemoryCategoryRepository([...BASE_CATEGORIES]);
    const templates = new InMemoryRecurringTemplateRepository([]);
    const catalog = new ManageCatalog(categories, new InMemoryPaymentMethodRepository([...methods]), templates);
    return { categories, templates, catalog };
  }

  it('las categorías del sistema no se editan ni archivan', async () => {
    const { catalog } = catalogSetup();
    const luz = BASE_CATEGORIES.find((c) => c.id === LUZ)!;
    await expect(catalog.updateCategory(luz, { name: 'Electricidad' }, BASE_CATEGORIES)).rejects.toBeInstanceOf(ValidationError);
    await expect(catalog.setCategoryArchived(luz, true)).rejects.toBeInstanceOf(ValidationError);
  });

  it('una subcategoría propia se edita y al archivarla sale de la lista para gastos nuevos', async () => {
    const { categories, catalog } = catalogSetup();
    const celular: Category = await categories.create({ householdId: H, name: 'Celular', parentId: SERVICIOS, color: '#257DE0', icon: 'smartphone' });
    const all = await categories.findAll(H);
    await expect(catalog.updateCategory(celular, { name: 'luz' }, all)).rejects.toBeInstanceOf(ValidationError);
    expect((await catalog.updateCategory(celular, { name: 'Celular y datos' }, all)).name).toBe('Celular y datos');

    await catalog.setCategoryArchived(celular, true);
    expect((await categories.findAll(H)).some((c) => c.id === celular.id)).toBe(false);
    expect((await categories.findAll(H, { includeArchived: true })).find((c) => c.id === celular.id)?.isArchived).toBe(true);
  });

  it('medios de pago: día de vencimiento válido y archivado', async () => {
    const { catalog } = catalogSetup();
    await expect(catalog.updatePaymentMethod('pm-naranja', { dueDay: 32 })).rejects.toBeInstanceOf(ValidationError);
    expect((await catalog.updatePaymentMethod('pm-naranja', { dueDay: 12 })).dueDay).toBe(12);
    expect((await catalog.setPaymentMethodActive('pm-cash', false)).isActive).toBe(false);
  });

  it('gastos fijos: pausar, reactivar y dar de baja', async () => {
    const { templates, catalog } = catalogSetup();
    const tpl: RecurringTemplate = await templates.create({
      householdId: H, concept: 'Luz', categoryId: LUZ, estimatedAmount: 1000, startPeriod: Period.parse('2027-01'),
    });
    expect(templateState(tpl)).toBe('active');
    expect(templateState(await catalog.setTemplateActive(tpl.id, false))).toBe('paused');
    expect(templateState(await catalog.setTemplateActive(tpl.id, true))).toBe('active');
    expect((await catalog.updateTemplate(tpl.id, { estimatedAmount: 1234.567 })).estimatedAmount).toBe(1234.57);
    // Empieza en enero pero se da de baja en diciembre: el fin no puede quedar antes del inicio.
    const ended = await catalog.endTemplate(tpl.id, Period.parse('2026-12'));
    expect(templateState(ended)).toBe('ended');
    expect(ended.endPeriod?.key).toBe('2027-01');
    expect(await templates.findActive(H)).toHaveLength(0);
  });
});

describe('hogar', () => {
  it('nombre propio y código nuevo', async () => {
    const repo = new InMemoryHouseholdRepository([{ ...DEMO_HOUSEHOLD }]);
    await expect(repo.setMyDisplayName(DEMO_HOUSEHOLD.id, '   ')).rejects.toThrow();
    await repo.setMyDisplayName(DEMO_HOUSEHOLD.id, 'Lucas');
    expect((await repo.members(DEMO_HOUSEHOLD.id))[0].displayName).toBe('Lucas');
    const code = await repo.regenerateInviteCode(DEMO_HOUSEHOLD.id);
    expect(code).toMatch(/^[A-Z0-9]{8}$/);
    expect((await repo.findForCurrentUser())[0].inviteCode).toBe(code);
  });
});
