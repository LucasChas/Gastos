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
  const byCoupon = (c: string) => parsed.items.find((i) => i.externalId.endsWith(`:${c}`))!;

  it('lee vencimiento, número y totales, y la suma coincide', () => {
    expect(parsed).toMatchObject({ kind: 'card_statement', reference: '11112222', dueDate: '2026-12-10', total: 161500, totalUsd: 2 });
    expect(parsed.warnings.some((w) => /no coincide|no suman/.test(w))).toBe(false);
    expect(parsed.items).toHaveLength(10);
  });

  it('cada consumo vence con el resumen y se imputa a ese mes', () => {
    for (const item of parsed.items) expect(item).toMatchObject({ dueDate: '2026-12-10', periodKey: '2026-12', status: 'pending', paidWithCard: true });
    expect(byCoupon('6843')).toMatchObject({ description: 'SUPER CENTRO', amount: 40000, date: '2026-11-12' });
  });

  it('en cuotas carga sólo la cuota de este resumen (D5)', () => {
    expect(byCoupon('190')).toMatchObject({ description: 'HELADERA SA (cuota 5/6)', amount: 50000 });
  });

  it('deja destildadas las cuotas de Plan Z de compras anteriores', () => {
    expect(byCoupon('355025')).toMatchObject({ description: 'Cuota Plan Z NOV/26 (2/3)' });
    expect(byCoupon('355025').skipReason).toMatch(/Plan Z/);
  });

  it('pasa los dólares a pesos con la cotización del resumen y los deja estimados', () => {
    expect(byCoupon('574774')).toMatchObject({ amount: 3000, isEstimated: true });
    expect(byCoupon('574774').notes).toMatch(/u\$s 2,00 .*puede cambiar al pagar/);
    expect(byCoupon('574774').notes).toMatch(/adicional \(Beto\)/);
    expect(parsed.warnings.some((w) => /dólares/.test(w))).toBe(true);
  });

  it('comisión, IVA y sellos como gastos de la tarjeta; ignora el pago anterior', () => {
    const charges = parsed.items.filter((i) => i.categoryHint === 'tarjetas').map((i) => [i.description, i.amount]);
    expect(charges).toEqual([
      ['Comision por mantenimiento de cuenta', 1000],
      ['IVA de la tarjeta', 210],
      ['Impuesto de sellos', 5290],
    ]);
    expect(parsed.items.some((i) => /PAGO EN PESOS/.test(i.description))).toBe(false);
  });

  it('referencias estables para no duplicar al reimportar', () => {
    const again = naranjaStatementParser.parse(NARANJA_TEXT);
    expect(again.items.map((i) => i.externalId)).toEqual(parsed.items.map((i) => i.externalId));
    expect(new Set(parsed.items.map((i) => i.externalId)).size).toBe(parsed.items.length);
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
