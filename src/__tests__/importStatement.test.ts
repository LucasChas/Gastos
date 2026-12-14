import { describe, expect, it } from 'vitest';
import { PdfParserAdapter } from '../adapters/ingestion/automated/PdfParserAdapter';
import { STATEMENT_PARSERS } from '../adapters/ingestion/automated/parsers';
import { AdapterRegistry } from '../application/ingestion/AdapterRegistry';
import { ImportStatement } from '../application/use-cases/ImportStatement';
import { IngestExpenses } from '../application/use-cases/IngestExpenses';
import { ManageAttachments } from '../application/use-cases/ManageAttachments';
import type { LocalFile } from '../domain/entities/Attachment';
import type { PaymentMethod } from '../domain/entities/PaymentMethod';
import { Period } from '../domain/value-objects/Period';
import {
  InMemoryAttachmentRepository,
  InMemoryCategoryRepository,
  InMemoryExpenseItemRepository,
  InMemoryExpenseRepository,
  InMemoryPaymentMethodRepository,
} from '../infrastructure/memory/InMemoryRepositories';
import { BASE_CATEGORIES } from '../infrastructure/memory/demoData';
import { EPEC_TEXT, NARANJA_TEXT } from './fixtures/statements';

const H = 'h1';
const LUZ = '10000000-0000-0000-0000-000000000011';
const SUPER = '10000000-0000-0000-0000-000000000002';
const NARANJA: PaymentMethod = {
  id: 'pm-naranja', householdId: H, name: 'Tarjeta Naranja', type: 'credit_card', issuer: 'Naranja X',
  lastFour: null, closingDay: 27, dueDay: 10, isActive: true,
};
const pdf: LocalFile = { uri: 'file://doc.pdf', name: 'doc.pdf', mimeType: 'application/pdf', size: 1234 };

function setup(text: string) {
  const expenses = new InMemoryExpenseRepository();
  const categories = new InMemoryCategoryRepository(BASE_CATEGORIES);
  const attachments = new InMemoryAttachmentRepository();
  const reader = new PdfParserAdapter({ extractText: async () => text }, STATEMENT_PARSERS);
  const ingest = new IngestExpenses(new AdapterRegistry().register(reader), expenses, categories);
  const manageAttachments = new ManageAttachments(attachments, async () => new ArrayBuffer(1234));
  const items = new InMemoryExpenseItemRepository();
  const useCase = new ImportStatement(
    reader, ingest, expenses, categories, new InMemoryPaymentMethodRepository([NARANJA]), manageAttachments, items,
  );
  return { expenses, attachments, items, useCase };
}

const base = { householdId: H, sourceType: 'manual' as const, status: 'pending' as const };

describe('Importar factura (EPEC)', () => {
  it('completa el gasto fijo estimado del mes, le adjunta el PDF y no duplica (D8)', async () => {
    const { expenses, attachments, useCase } = setup(EPEC_TEXT);
    const fixed = await expenses.create({
      ...base, concept: 'Luz EPEC', categoryId: LUZ, amount: 90000, expenseDate: '2026-11-01',
      period: Period.parse('2026-11'), sourceType: 'recurring', recurringTemplateId: 't1', isEstimated: true,
      externalReferenceId: 'tpl:t1:2026-11', dueDate: '2026-11-15',
    });

    const preview = await useCase.preview(H, pdf);
    expect(preview.candidates).toHaveLength(1);
    expect(preview.candidates[0]).toMatchObject({ selected: true, categoryId: LUZ, match: { kind: 'estimated' } });

    const outcome = await useCase.confirm(H, preview, { choices: {} }, pdf);
    expect(outcome.completed[0]).toMatchObject({ id: fixed.id, amount: 125928.9, dueDate: '2026-11-25', isEstimated: false });
    expect(outcome.created).toHaveLength(0);
    expect(await attachments.listForExpense(fixed.id)).toHaveLength(1);

    // Reimportar: ya no es estimado y el monto coincide → aparece como ya cargado, destildado.
    const again = await useCase.preview(H, pdf);
    expect(again.candidates[0]).toMatchObject({ selected: false, match: { kind: 'similar' } });
  });

  it('sin gasto fijo, crea el gasto con la categoría Luz', async () => {
    const { useCase } = setup(EPEC_TEXT);
    const preview = await useCase.preview(H, pdf);
    const outcome = await useCase.confirm(H, preview, { choices: {} }, pdf);
    expect(outcome.created[0]).toMatchObject({
      concept: 'Luz EPEC', categoryId: LUZ, amount: 125928.9, sourceType: 'pdf_parser', paymentMethodId: null,
    });
    expect(outcome.attachedTo?.id).toBe(outcome.created[0].id);
  });
});

describe('Importar resumen (Naranja)', () => {
  const TARJETAS = BASE_CATEGORIES.find((c) => c.name === 'Tarjetas de Crédito')!.id;

  it('un solo gasto en Tarjetas con los consumos como detalle y el PDF adjunto (E1, E2)', async () => {
    const { items, attachments, useCase } = setup(NARANJA_TEXT);
    const preview = await useCase.preview(H, pdf);
    expect(preview.candidates).toHaveLength(1);
    expect(preview.candidates[0]).toMatchObject({ selected: true, categoryId: TARJETAS, amount: 164500 });

    const outcome = await useCase.confirm(H, preview, { choices: {}, payment: { optionId: 'total' } }, pdf);
    expect(outcome.created).toHaveLength(1);
    const card = outcome.created[0];
    expect(card).toMatchObject({
      concept: 'Tarjeta Naranja · resumen diciembre', categoryId: TARJETAS, amount: 164500, isEstimated: true,
      dueDate: '2026-12-10', externalReferenceId: 'pdf:naranja:11112222', paymentMethodId: null,
    });
    expect(card.period.key).toBe('2026-12');
    expect(card.notes).toMatch(/Total del resumen 11112222/);
    expect(outcome.detailCount).toBe(10);
    const saved = await items.listForExpense(card.id);
    expect(saved.map((i) => i.position)).toEqual([...Array(10).keys()]);
    expect(saved.reduce((sum, i) => sum + i.amount, 0)).toBe(164500);
    expect(await attachments.listForExpense(card.id)).toHaveLength(1);
  });

  it('carga lo que se elige pagar: Plan Z, pago mínimo u otro monto (E4)', async () => {
    const { useCase } = setup(NARANJA_TEXT);
    const preview = await useCase.preview(H, pdf);
    const z3 = await useCase.confirm(H, preview, { choices: {}, payment: { optionId: 'plan_z_3' } }, null);
    expect(z3.created[0]).toMatchObject({ amount: 63000, isEstimated: true });
    expect(z3.created[0].notes).toMatch(/Pago elegido: Plan Z en 3 y 2 cuotas de \$51\.000,00/);

    const again = await useCase.preview(H, pdf);
    expect(again.candidates[0]).toMatchObject({ selected: true, match: { kind: 'imported' } });
    const min = await useCase.confirm(H, again, { choices: {}, payment: { optionId: 'minimum' } }, null);
    expect(min.created).toHaveLength(0);
    expect(min.updated[0]).toMatchObject({ id: z3.created[0].id, amount: 20000, isEstimated: false });

    const custom = await useCase.confirm(H, await useCase.preview(H, pdf), { choices: {}, payment: { optionId: 'custom', amount: 100000 } }, null);
    expect(custom.updated[0]).toMatchObject({ amount: 100000, isEstimated: false });
    expect(custom.updated[0].notes).toMatch(/^Pago elegido: otro monto/);
  });

  it('propone quitar las compras cargadas a mano que están en el resumen (E3)', async () => {
    const { expenses, items, useCase } = setup(NARANJA_TEXT);
    const manual = await expenses.create({
      ...base, concept: 'Súper', categoryId: SUPER, amount: 40000, expenseDate: '2026-11-14',
      period: Period.parse('2026-11'), paymentMethodId: 'pm-naranja',
    });
    // Mismo monto pero diez días de diferencia: no es la misma compra.
    const other = await expenses.create({
      ...base, concept: 'Otra', categoryId: SUPER, amount: 40000, expenseDate: '2026-11-25', period: Period.parse('2026-11'),
    });

    const preview = await useCase.preview(H, pdf);
    expect(preview.duplicates.map((d) => [d.expense.id, d.detail.description])).toEqual([[manual.id, 'SUPER CENTRO']]);

    const outcome = await useCase.confirm(
      H, preview, { choices: {}, removeExpenseIds: [manual.id, other.id] }, null,
    );
    expect(outcome.removed).toBe(1);
    expect(await expenses.findById(manual.id)).toBeNull();
    expect(await expenses.findById(other.id)).not.toBeNull();

    // Reimportar reemplaza el detalle, no lo duplica.
    await useCase.confirm(H, await useCase.preview(H, pdf), { choices: {} }, null);
    expect(await items.listForExpense(outcome.created[0].id)).toHaveLength(10);
  });
});
