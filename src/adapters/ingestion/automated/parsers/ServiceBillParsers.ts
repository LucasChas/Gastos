import type { ParsedStatement, StatementItem, StatementParser } from '../PdfParserAdapter';
import { amountOf, capture, dateOf, formatChanged, pesos, spanishDateAfter } from './text';

/**
 * Facturas de servicios: cada PDF es UN gasto. Se imputan al mes del vencimiento
 * (como los gastos fijos pre-cargados), y si ese mes ya hay un gasto fijo
 * estimado equivalente, la importación lo completa en lugar de duplicarlo (D8).
 */
function bill(
  issuer: string,
  title: string,
  reference: string,
  item: Omit<StatementItem, 'externalId' | 'periodKey'> & { dueDate: string | null },
  warnings: string[] = [],
): ParsedStatement {
  return {
    issuer,
    title,
    kind: 'bill',
    reference,
    dueDate: item.dueDate,
    total: Number(item.amount),
    items: [{ ...item, externalId: `${issuer}:${reference}`, periodKey: (item.dueDate ?? item.date).slice(0, 7) }],
    warnings,
  };
}

/** Factura de luz de EPEC (Córdoba). Dos liquidaciones por bimestre. */
export const epecParser: StatementParser = {
  issuer: 'epec',
  displayName: 'Luz EPEC',
  canParse: (text) => /EMPRESA PROVINCIAL DE ENERG[IÍ]A DE C[OÓ]RDOBA/i.test(text) && /TOTAL A PAGAR/i.test(text),
  parse(text) {
    const number = capture(text, /\bB\s*\(\d+\)\s*N°\s*([\d-]+)/) ?? capture(text, /N°\s*(\d{5}-\d{8})/);
    const total = amountOf(text, /TOTAL A PAGAR:\s*\$\s*([\d.,]+)/i);
    const due = dateOf(text, /VENCIMIENTO:\s*(\d{2}\/\d{2}\/\d{4})/i);
    if (!number || total === null || !due) throw formatChanged('EPEC', 'el número, el total o el vencimiento');
    const issued = dateOf(text, /C[OÓ]RDOBA\s+(\d{2}\/\d{2}\/\d{4})/) ?? due;
    const year = capture(text, /AÑO:\s*(\d{4})/i);
    const bimester = capture(text, /BIMESTRE:\s*(\d+)/i);
    const settlement = capture(text, /LIQUIDACI[OÓ]N\s+(\d)\b/i);
    const kwh = capture(text, /TOTAL FACTURADO EN ESTA LIQUIDACI[OÓ]N[^\n]*?(\d+)\s*kWh/i);
    const details = [
      bimester && year ? `Bimestre ${bimester}/${year}` : null,
      settlement ? `liquidación ${settlement} de 2` : null,
      kwh ? `${kwh} kWh` : null,
      `factura ${number}`,
    ].filter(Boolean);
    return bill('epec', 'Luz EPEC', number, {
      description: 'Luz EPEC',
      amount: total,
      date: issued,
      dueDate: due,
      categoryHint: 'luz',
      matchKeywords: ['epec', 'luz'],
      notes: details.join(' · '),
      raw: { issuer: 'epec', invoice: number, kwh: kwh ? Number(kwh) : null, bimester, year, settlement },
    });
  },
};

/** Factura de Personal (telefonía móvil). */
export const personalParser: StatementParser = {
  issuer: 'personal',
  displayName: 'Personal',
  canParse: (text) => /Tu Resumen de Servicios/i.test(text) && /PERSONAL/.test(text) && /Factura N°/i.test(text),
  parse(text) {
    const number = capture(text, /Factura N°:?\s*B?(\d{5}-\d{8})/i);
    const month = amountOf(text, /TOTAL DE SERVICIOS DEL MES\s*\$\s*([\d.,]+)/i);
    const due = dateOf(text, /vence el d[ií]a\s*(\d{2}\/\d{2}\/\d{4})/i) ?? dateOf(text, /Fecha de Vencimiento:?\s*(\d{2}\/\d{2}\/\d{4})/i);
    if (!number || month === null || !due) throw formatChanged('Personal', 'el número de factura, el total o el vencimiento');
    const toPay = amountOf(text, /TOTAL A PAGAR\s*\$\s*([\d.,]+)/i) ?? month;
    const issued = dateOf(text, /Fecha de Emisi[oó]n\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i) ?? due;
    const autoDebit = /DEBITO AUTOMATICO/i.test(text);
    const warnings =
      toPay > month + 1
        ? [`El total a pagar (${pesos(toPay)}) incluye saldo anterior; se carga sólo lo del mes.`]
        : [];
    return bill(
      'personal',
      'Personal',
      number,
      {
        description: 'Personal (celular)',
        amount: month,
        date: issued,
        dueDate: due,
        categoryHint: 'celular',
        matchKeywords: ['personal', 'celular'],
        notes: [autoDebit ? 'Débito automático (Personal Pay)' : null, `factura ${number}`].filter(Boolean).join(' · '),
        raw: { issuer: 'personal', invoice: number, toPay },
      },
      warnings,
    );
  },
};

/** Recibo de Starlink. Si "Total adeudado" es 0, ya está pagado. */
export const starlinkParser: StatementParser = {
  issuer: 'starlink',
  displayName: 'Internet Starlink',
  canParse: (text) => /Starlink/i.test(text) && /Recibo/i.test(text) && /Cargos totales/i.test(text),
  parse(text) {
    const charges = amountOf(text, /Cargos totales\s+ARS\s*([\d.,]+)/i);
    const owed = amountOf(text, /Total adeudado\s+ARS\s*([\d.,]+)/i);
    const issued = spanishDateAfter(text, /Fecha del recibo:/i);
    const due = spanishDateAfter(text, /Fecha l[ií]mite de pago:/i) ?? issued;
    if (charges === null || !due) throw formatChanged('Starlink', 'los cargos totales o la fecha de pago');
    const invoice = capture(text, /\b(INV-[A-Z0-9-]+)/);
    const account = capture(text, /\b(ACC-[A-Z0-9-]+)/);
    // La vista previa ("PREVIEW") todavía no tiene número: se identifica por cuenta y fecha.
    const reference = invoice ?? `${account ?? 'cuenta'}-${due}`;
    const paid = owed === 0;
    return bill('starlink', 'Internet Starlink', reference, {
      description: 'Internet Starlink',
      amount: charges,
      date: issued ?? due,
      dueDate: due,
      status: paid ? 'paid' : 'pending',
      paidDate: paid ? due : null,
      categoryHint: 'internet',
      matchKeywords: ['starlink', 'internet'],
      notes: invoice ? `recibo ${invoice}` : 'recibo sin número (vista previa)',
      raw: { issuer: 'starlink', invoice, owed },
    });
  },
};

/** Boleta del Servicio de Agua municipal (cuota mensual con dos vencimientos). */
export const waterParser: StatementParser = {
  issuer: 'agua',
  displayName: 'Agua',
  canParse: (text) => /Servicio de Agua/i.test(text) && /CUOTA\s+\d{3}\/\d{4}/.test(text),
  parse(text) {
    const account = capture(text, /Cuenta:\s*(\d+)/);
    const cuota = /CUOTA\s+(\d{3})\/(\d{4})/.exec(text);
    const totals = /TOTAL A PAGAR:\s*\$\s*([\d.,]+)\s+\$\s*([\d.,]+)/i.exec(text);
    const dues = /VENCIMIENTOS:\s*(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})/i.exec(text);
    if (!account || !cuota || !totals || !dues) throw formatChanged('agua', 'la cuenta, la cuota, el total o los vencimientos');
    const first = amountOf(totals[1], /(.+)/)!;
    const due = dateOf(dues[1], /(.+)/);
    const second = dateOf(dues[2], /(.+)/);
    // Las boletas cobradas en ventanilla traen el sello del cajero con la fecha.
    const paidOn = /Cajero:/i.test(text) ? dateOf(text, /Cajero:[\s\S]{0,200}?Fecha:\s*(\d{2}\/\d{2}\/\d{4})/i) : null;
    const reference = `${account}-${cuota[2]}-${cuota[1]}`;
    return bill('agua', 'Agua', reference, {
      description: 'Agua',
      amount: first,
      date: due ?? paidOn ?? `${cuota[2]}-01-01`,
      dueDate: due,
      status: paidOn ? 'paid' : 'pending',
      paidDate: paidOn,
      categoryHint: 'agua',
      matchKeywords: ['agua'],
      notes: `Cuota ${cuota[1]}/${cuota[2]}${second ? ` · 2.º vencimiento ${second.split('-').reverse().join('/')}: ${pesos(amountOf(totals[2], /(.+)/) ?? 0)}` : ''}`,
      raw: { issuer: 'agua', account, cuota: `${cuota[1]}/${cuota[2]}`, secondDue: second, secondAmount: amountOf(totals[2], /(.+)/) },
    });
  },
};
