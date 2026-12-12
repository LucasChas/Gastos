import { describe, expect, it } from 'vitest';
import { parseStatementText, UnknownPdfError } from '../adapters/ingestion/automated/PdfParserAdapter';
import {
  STATEMENT_PARSERS,
  epecParser,
  naranjaStatementParser,
  personalParser,
  starlinkParser,
  waterParser,
} from '../adapters/ingestion/automated/parsers';
import { EPEC_TEXT, NARANJA_TEXT, PERSONAL_TEXT, starlink, water } from './fixtures/statements';

describe('detección del proveedor', () => {
  it.each([
    [NARANJA_TEXT, 'naranja'],
    [EPEC_TEXT, 'epec'],
    [PERSONAL_TEXT, 'personal'],
    [starlink('0,00'), 'starlink'],
    [water(false), 'agua'],
  ])('reconoce %#', (text, issuer) => expect(parseStatementText(text, STATEMENT_PARSERS).issuer).toBe(issuer));

  it('avisa qué PDF sabe leer si no reconoce el formato', () => {
    expect(() => parseStatementText('Factura de otro proveedor', STATEMENT_PARSERS)).toThrow(UnknownPdfError);
  });
});

describe('Tarjeta Naranja', () => {
  const parsed = naranjaStatementParser.parse(NARANJA_TEXT);
  const details = parsed.details ?? [];
  const detail = (d: string) => details.find((x) => x.description === d)!;

  it('lee vencimiento, número y totales, y el detalle suma el total', () => {
    expect(parsed).toMatchObject({ kind: 'card_statement', reference: '11112222', dueDate: '2026-12-10', total: 161500, totalUsd: 2, usdRate: 1500 });
    expect(parsed.warnings.some((w) => /no coincide|no suman/.test(w))).toBe(false);
    expect(details).toHaveLength(10);
  });

  it('un solo gasto "Tarjeta Naranja" por el total, con los dólares pesificados (E1/E2)', () => {
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toMatchObject({
      externalId: 'naranja:11112222',
      description: 'Tarjeta Naranja · resumen diciembre',
      amount: 164500,
      date: '2026-11-27',
      dueDate: '2026-12-10',
      periodKey: '2026-12',
      categoryHint: 'tarjetas',
      isEstimated: true,
    });
  });

  it('detalle agrupado: titular, adicional y cargos de la tarjeta', () => {
    expect(detail('SUPER CENTRO')).toMatchObject({ amount: 40000, date: '2026-11-12', group: 'Titular' });
    expect(detail('HELADERA SA')).toMatchObject({ amount: 50000, installment: 'cuota 5/6' });
    expect(detail('LIBRERIA').group).toMatch(/Adicional \(Beto\)/);
    const charges = details.filter((d) => d.isCardCharge).map((d) => [d.description, d.amount]);
    expect(charges).toEqual([
      ['Comision por mantenimiento de cuenta', 1000],
      ['IVA', 210],
      ['Impuesto de sellos', 5290],
    ]);
    expect(details.some((d) => /PAGO EN PESOS/.test(d.description))).toBe(false);
  });

  it('cuotas de Plan Z de resúmenes anteriores y consumos en dólares', () => {
    expect(detail('Cuota Plan Z NOV/26')).toMatchObject({ amount: 30000, notes: expect.stringMatching(/Plan Z/) });
    expect(detail('SERVICIO DIGITAL')).toMatchObject({ amount: 3000, usdAmount: 2 });
    expect(parsed.warnings.some((w) => /u\$s 2,00 .*estimado/.test(w))).toBe(true);
  });

  it('opciones de pago: total, Plan Z en 3 y en 2, pago mínimo (E4)', () => {
    expect(parsed.paymentOptions).toEqual([
      { id: 'total', label: 'Total', amount: 161500, plusUsd: true, detail: null },
      { id: 'plan_z_3', label: 'Plan Z en 3', amount: 60000, plusUsd: true, detail: 'y 2 cuotas de $51.000,00 sin interés' },
      { id: 'plan_z_2', label: 'Plan Z en 2', amount: 90000, plusUsd: true, detail: 'y 1 cuota de $75.000,00 sin interés' },
      { id: 'minimum', label: 'Pago mínimo', amount: 20000, plusUsd: false, detail: 'y 6 cuotas de $28.000,00 con interés' },
    ]);
  });

  it('avisa si lo leído no suma el total', () => {
    const broken = NARANJA_TEXT.replace('$ 161.500,00+', '$ 170.000,00+');
    expect(naranjaStatementParser.parse(broken).warnings.join(' ')).toMatch(/no coincide/);
  });
});

describe('facturas de servicios', () => {
  it('EPEC: total, 1.er vencimiento, mes del vencimiento y kWh', () => {
    const p = epecParser.parse(EPEC_TEXT);
    expect(p).toMatchObject({ kind: 'bill', reference: '00026-11111111', total: 125928.9, dueDate: '2026-11-25' });
    expect(p.items[0]).toMatchObject({ description: 'Luz EPEC', date: '2026-11-13', periodKey: '2026-11', externalId: 'epec:00026-11111111' });
    expect(p.items[0].notes).toContain('300 kWh');
    expect(p.items[0].raw).toMatchObject({ kwh: 300 });
  });

  it('Personal: carga lo del mes aunque el total incluya saldo anterior', () => {
    const p = personalParser.parse(PERSONAL_TEXT);
    expect(p.items[0]).toMatchObject({ amount: 64437.61, dueDate: '2026-12-10', date: '2026-11-28', externalId: 'personal:05000-12345678' });
    const withDebt = personalParser.parse(PERSONAL_TEXT.replace('TOTAL A PAGAR   ', 'TOTAL A PAGAR   ').replace(/(TOTAL A PAGAR\s+)\$ 64\.437,61/, '$1$ 130.000,00'));
    expect(withDebt.items[0].amount).toBe(64437.61);
    expect(withDebt.warnings[0]).toMatch(/saldo anterior/);
  });

  it('Starlink: fechas partidas en dos líneas; pagado si no se adeuda nada', () => {
    const paid = starlinkParser.parse(starlink('0,00'));
    expect(paid.items[0]).toMatchObject({ amount: 65000, date: '2026-12-23', dueDate: '2026-12-23', status: 'paid' });
    const pending = starlinkParser.parse(starlink('65.000,00', 'PREVIEW'));
    expect(pending.items[0]).toMatchObject({ status: 'pending', externalId: 'starlink:ACC-DF-00000000-00000-00-2026-12-23' });
  });

  it('Agua: 1.er vencimiento; pagada si tiene el sello del cajero', () => {
    const pending = waterParser.parse(water(false));
    expect(pending.items[0]).toMatchObject({ amount: 28841.06, dueDate: '2026-11-11', status: 'pending', externalId: 'agua:00001-2026-009' });
    expect(pending.items[0].notes).toContain('18/11/2026');
    expect(waterParser.parse(water(true)).items[0]).toMatchObject({ status: 'paid', paidDate: '2026-11-10' });
  });

  it('si cambia el formato, no carga nada a medias', () => {
    expect(() => epecParser.parse(EPEC_TEXT.replace(/VENCIMIENTO:.*\n/, ''))).toThrow(/cargalo a mano/);
  });
});
