import { describe, expect, it } from 'vitest';
import { PdfParserAdapter } from '../adapters/ingestion/automated/PdfParserAdapter';
import { STATEMENT_PARSERS } from '../adapters/ingestion/automated/parsers';
import { AdapterRegistry } from '../application/ingestion/AdapterRegistry';
import { ImportStatement } from '../application/use-cases/ImportStatement';
import { IngestExpenses } from '../application/use-cases/IngestExpenses';
import { ManageAttachments } from '../application/use-cases/ManageAttachments';
import { ManageExpense } from '../application/use-cases/ManageExpense';
import type { LocalFile } from '../domain/entities/Attachment';
import type { PaymentMethod } from '../domain/entities/PaymentMethod';
import { Period } from '../domain/value-objects/Period';
import {
  InMemoryAttachmentRepository,
  InMemoryCategoryRepository,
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
  const useCase = new ImportStatement(
    reader, ingest, expenses, categories, new InMemoryPaymentMethodRepository([NARANJA]), manageAttachments,
  );
  return { expenses, attachments, useCase };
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

    const outcome = await useCase.confirm(H, preview, {}, pdf);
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
    const outcome = await useCase.confirm(H, preview, {}, pdf);
    expect(outcome.created[0]).toMatchObject({
      concept: 'Luz EPEC', categoryId: LUZ, amount: 125928.9, sourceType: 'pdf_parser', paymentMethodId: null,
    });
    expect(outcome.attachedTo?.id).toBe(outcome.created[0].id);
  });
});

describe('Importar resumen (Naranja)', () => {
  it('propone cada consumo con la tarjeta, destilda parecidos y cuotas de Plan Z (D6)', async () => {
    const { expenses, useCase } = setup(NARANJA_TEXT);
    // Cargado a mano antes: mismo monto, dos días de diferencia.
    await expenses.create({
      ...base, concept: 'Súper', categoryId: SUPER, amount: 40000, expenseDate: '2026-11-14', period: Period.parse('2026-11'),
    });
    // Historial: la librería ya se cargó alguna vez como Supermercado.
    await expenses.create({
      ...base, concept: 'Libreria', categoryId: SUPER, amount: 100, expenseDate: '2026-09-01', period: Period.parse('2026-09'),
    });

    const preview = await useCase.preview(H, pdf);
    expect(preview.cardMethod?.id).toBe('pm-naranja');
    const byConcept = (c: string) => preview.candidates.find((x) => x.item.description === c)!;
    expect(byConcept('SUPER CENTRO')).toMatchObject({ selected: false, match: { kind: 'similar' } });
    expect(byConcept('Cuota Plan Z NOV/26 (2/3)').selected).toBe(false);
    expect(byConcept('LIBRERIA').categoryId).toBe(SUPER);

    const outcome = await useCase.confirm(H, preview, { [byConcept('SUPER CENTRO').key]: { selected: true, categoryId: SUPER } }, pdf);
    expect(outcome.created).toHaveLength(9);
    expect(outcome.created.every((e) => e.paymentMethodId === 'pm-naranja' && e.dueDate === '2026-12-10')).toBe(true);
    expect(outcome.attachedTo).toBeNull();
    const usd = outcome.created.find((e) => e.concept === 'SERVICIO DIGITAL')!;
    expect(usd).toMatchObject({ amount: 3000, isEstimated: true });

    // "Marcar resumen pagado" pasa a pagados todos juntos.
    const paid = await new ManageExpense(expenses).markStatementPaid(outcome.created[0]);
    expect(paid).toHaveLength(9);
    const december = await expenses.findByPeriodRange(H, Period.parse('2026-12'), Period.parse('2026-12'));
    expect(december.every((e) => e.status === 'paid')).toBe(true);

    // Reimportar: todo aparece como ya importado y destildado.
    const again = await useCase.preview(H, pdf);
    expect(again.candidates.filter((c) => c.match?.kind === 'imported')).toHaveLength(9);
    expect(again.candidates.every((c) => !c.selected)).toBe(true);
  });
});
