import { describe, expect, it } from 'vitest';
import { ManualExpenseAdapter } from '../adapters/ingestion/ManualExpenseAdapter';
import { RecurringTemplateAdapter } from '../adapters/ingestion/RecurringTemplateAdapter';
import { PdfParserAdapter } from '../adapters/ingestion/automated/PdfParserAdapter';
import { naranjaStatementParser } from '../adapters/ingestion/automated/parsers/CardStatementTotalParser';
import { parseAmount } from '../domain/value-objects/parseAmount';
import { AdapterRegistry } from '../application/ingestion/AdapterRegistry';
import { IngestExpenses } from '../application/use-cases/IngestExpenses';
import { PrepareRecurringExpenses } from '../application/use-cases/PrepareRecurringExpenses';
import { RegisterManualExpense } from '../application/use-cases/RegisterManualExpense';
import { ValidationError } from '../domain/errors';
import { Period } from '../domain/value-objects/Period';
import {
  InMemoryCategoryRepository,
  InMemoryExpenseRepository,
  InMemoryRecurringTemplateRepository,
} from '../infrastructure/memory/InMemoryRepositories';
import { BASE_CATEGORIES } from '../infrastructure/memory/demoData';

const H = 'h1';
const LUZ = '10000000-0000-0000-0000-000000000011';
const TARJETAS = '10000000-0000-0000-0000-000000000003';

function setup() {
  const expenses = new InMemoryExpenseRepository();
  const categories = new InMemoryCategoryRepository(BASE_CATEGORIES);
  const templates = new InMemoryRecurringTemplateRepository();
  const pdfText = `NARANJA X\nCierre actual: 25/10/2026\nVencimiento actual: 10/11/2026\nTOTAL A PAGAR $ 245.310,55`;
  const registry = new AdapterRegistry()
    .register(new ManualExpenseAdapter())
    .register(new RecurringTemplateAdapter(templates, expenses))
    .register(new PdfParserAdapter({ extractText: async () => pdfText }, [naranjaStatementParser]));
  const ingest = new IngestExpenses(registry, expenses, categories);
  return { expenses, templates, ingest, registry };
}

describe('parseAmount', () => {
  it.each([
    ['12.345,67', 12345.67],
    ['$ 1.500', 1500],
    ['1500.5', 1500.5],
    ['1.234.567', 1234567],
    ['-3,2', -3.2],
    ['abc', null],
  ])('%s -> %s', (input, expected) => expect(parseAmount(input)).toBe(expected));
});

describe('ManualExpenseAdapter', () => {
  it('valida el formulario', () => {
    const r = new ManualExpenseAdapter().validate({
      concept: '', amount: 'x', expenseDate: '2026-13-45', categoryId: '', status: 'paid',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['amount', 'categoryId', 'concept', 'expenseDate']);
  });

  it('se persiste vía IngestExpenses', async () => {
    const { ingest, expenses } = setup();
    const { created } = await ingest.execute('manual', {
      concept: ' Luz ', amount: '38.500,10', expenseDate: '2026-11-08', categoryId: LUZ, status: 'pending',
    }, { householdId: H });
    expect(created[0]).toMatchObject({ concept: 'Luz', amount: 38500.1, sourceType: 'manual' });
    expect(created[0].period.key).toBe('2026-11');
    expect(await expenses.findByPeriodRange(H, Period.parse('2026-11'), Period.parse('2026-11'))).toHaveLength(1);
  });

  it('rechaza entradas inválidas con ValidationError', async () => {
    const { ingest } = setup();
    await expect(
      ingest.execute('manual', { concept: 'x', amount: -1, expenseDate: '2026-11-01', categoryId: LUZ, status: 'paid' }, { householdId: H }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('Plantillas recurrentes', () => {
  it('pre-carga el mes con el último monto real, de forma idempotente', async () => {
    const { ingest, templates, expenses } = setup();
    const register = new RegisterManualExpense(ingest, templates, expenses);
    await register.execute({
      householdId: H, concept: 'Luz - Edenor', amount: 40000, expenseDate: '2026-10-08',
      categoryId: LUZ, status: 'paid', makeRecurring: true, dueDay: 31,
    });

    const prepare = new PrepareRecurringExpenses(ingest);
    const nov = Period.parse('2026-11');
    const first = await prepare.execute(H, nov);
    const second = await prepare.execute(H, nov);

    expect(first.created).toHaveLength(1);
    expect(first.created[0]).toMatchObject({ amount: 40000, status: 'pending', isEstimated: true, dueDate: '2026-11-30' });
    expect(second.created).toHaveLength(0);
    expect(await expenses.findByPeriodRange(H, nov, nov)).toHaveLength(1);
  });
});

describe('PdfParserAdapter (conector futuro con gateway simulado)', () => {
  it('extrae el total del resumen y es idempotente por referencia externa', async () => {
    const { ingest } = setup();
    const run = () => ingest.execute('pdf', { fileUri: 'file://resumen.pdf' }, { householdId: H });
    const first = await run();
    expect(first.created[0]).toMatchObject({
      amount: 245310.55,
      categoryId: TARJETAS,
      sourceType: 'pdf_parser',
      dueDate: '2026-11-10',
      externalReferenceId: 'pdf.auto:statement:2026-10-25',
    });
    expect(first.created[0].period.key).toBe('2026-11');
    const second = await run();
    expect(second.created).toHaveLength(0);
    expect(second.updated).toHaveLength(1);
  });
});

describe('AdapterRegistry', () => {
  it('impide ids duplicados', () => {
    expect(() => new AdapterRegistry().register(new ManualExpenseAdapter()).register(new ManualExpenseAdapter())).toThrow();
  });
});
