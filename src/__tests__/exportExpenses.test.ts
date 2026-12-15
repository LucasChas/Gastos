import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { ExportStore } from '../application/ports/ExportStore';
import { ExportExpenses, exportFileName } from '../application/use-cases/ExportExpenses';
import type { PaymentMethod } from '../domain/entities/PaymentMethod';
import { Period } from '../domain/value-objects/Period';
import { buildCsv, spreadsheetEncoder } from '../infrastructure/files/xlsx';
import {
  InMemoryCategoryRepository,
  InMemoryExpenseItemRepository,
  InMemoryExpenseRepository,
  InMemoryHouseholdRepository,
  InMemoryPaymentMethodRepository,
} from '../infrastructure/memory/InMemoryRepositories';
import { BASE_CATEGORIES, DEMO_HOUSEHOLD } from '../infrastructure/memory/demoData';

const H = DEMO_HOUSEHOLD.id;
const SUPER = '10000000-0000-0000-0000-000000000002';
const TARJETAS = '10000000-0000-0000-0000-000000000003';
const MP: PaymentMethod = {
  id: 'pm-mp', householdId: H, name: 'Mercado Pago', type: 'debit', issuer: null,
  lastFour: null, closingDay: null, dueDay: null, isActive: true,
};
const base = { householdId: H, sourceType: 'manual' as const, status: 'pending' as const };

async function setup() {
  const expenses = new InMemoryExpenseRepository();
  const items = new InMemoryExpenseItemRepository();
  const saved: { name: string; bytes: Uint8Array; type: string }[] = [];
  const store: ExportStore = {
    save: async (_h, name, bytes, type) => {
      saved.push({ name, bytes, type });
      return `https://descarga/${name}`;
    },
  };
  const useCase = new ExportExpenses(
    expenses,
    new InMemoryCategoryRepository(BASE_CATEGORIES),
    new InMemoryPaymentMethodRepository([MP]),
    new InMemoryHouseholdRepository([DEMO_HOUSEHOLD]),
    items,
    spreadsheetEncoder,
    store,
  );
  await expenses.create({
    ...base, concept: 'Súper "Día" & más', categoryId: SUPER, amount: 12345.5, expenseDate: '2026-11-14',
    period: Period.parse('2026-11'), status: 'paid', paymentMethodId: MP.id,
  });
  const card = await expenses.create({
    ...base, concept: 'Tarjeta Naranja · resumen diciembre', categoryId: TARJETAS, amount: 164500, expenseDate: '2026-11-27',
    period: Period.parse('2026-12'), sourceType: 'pdf_parser', isEstimated: true, dueDate: '2026-12-10',
  });
  await items.replaceForExpense(H, card.id, [
    { date: '2026-11-12', description: 'SUPER CENTRO', amount: 40000, usdAmount: null, installment: null, group: 'Titular', notes: null },
    { date: '2026-10-24', description: 'SERVICIO DIGITAL', amount: 3000, usdAmount: 2, installment: null, group: 'Titular', notes: null },
  ]);
  const deleted = await expenses.create({
    ...base, concept: 'Borrado', categoryId: SUPER, amount: 1, expenseDate: '2026-11-02', period: Period.parse('2026-11'),
  });
  await expenses.softDelete(deleted.id);
  return { useCase, saved };
}

const sheetXml = (bytes: Uint8Array, n: number) => strFromU8(unzipSync(bytes)[`xl/worksheets/sheet${n}.xml`]);

describe('Exportar (3.3)', () => {
  it('arma un Excel con los gastos y el detalle de los resúmenes', async () => {
    const { useCase, saved } = await setup();
    const result = await useCase.execute(H, {
      from: Period.parse('2026-11'), to: Period.parse('2026-12'), format: 'xlsx', includeDetails: true,
    });
    expect(result).toMatchObject({ fileName: 'gastos-2026-11-a-2026-12.xlsx', expenseCount: 2, detailCount: 2 });
    expect(result.url).toBe('https://descarga/gastos-2026-11-a-2026-12.xlsx');

    const files = unzipSync(saved[0].bytes);
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']),
    );
    expect(strFromU8(files['xl/workbook.xml'])).toContain('name="Detalle de resúmenes"');
    const gastos = sheetXml(saved[0].bytes, 1);
    expect(gastos).toContain('<t xml:space="preserve">Súper &quot;Día&quot; &amp; más</t>');
    expect(gastos).toContain('<v>12345.5</v>');
    expect(gastos).toContain('Mercado Pago');
    expect(gastos).toContain('14/11/2026');
    expect(gastos).not.toContain('Borrado');
    expect(sheetXml(saved[0].bytes, 2)).toContain('SERVICIO DIGITAL');
  });

  it('CSV con punto y coma, coma decimal y BOM; sin hoja de detalle', async () => {
    const { useCase, saved } = await setup();
    const result = await useCase.execute(H, {
      from: Period.parse('2026-11'), to: Period.parse('2026-11'), format: 'csv', includeDetails: true,
    });
    expect(result).toMatchObject({ fileName: 'gastos-2026-11.csv', expenseCount: 1, detailCount: 0 });
    expect([...saved[0].bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = strFromU8(saved[0].bytes);
    expect(text).toContain('Fecha;Mes;Concepto;Categoría');
    expect(text).toContain('14/11/2026;2026-11;"Súper ""Día"" & más";Supermercado / Almacén;;12345,50;no;Pagado;');
  });

  it('avisa si no hay gastos y nombra el archivo del año', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute(H, { from: Period.parse('2025-01'), to: Period.parse('2025-12'), format: 'xlsx', includeDetails: false }),
    ).rejects.toThrow(/No hay gastos/);
    expect(exportFileName(Period.parse('2026-01'), Period.parse('2026-12'), 'xlsx')).toBe('gastos-2026.xlsx');
  });

  it('CSV escapa saltos de línea', () => {
    const text = strFromU8(buildCsv({ name: 'x', columns: [{ header: 'a' }], rows: [['uno\ndos']] }));
    expect(text).toContain('"uno\ndos"');
  });
});
