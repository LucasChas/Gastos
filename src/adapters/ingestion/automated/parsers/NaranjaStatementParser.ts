import { round2 } from '../../../../domain/services/ExpenseAnalytics';
import { parseAmount } from '../../../../domain/value-objects/parseAmount';
import type { ParsedStatement, PaymentOption, StatementDetail, StatementParser } from '../PdfParserAdapter';
import { amountOf, capture, dateOf, dmyToISO, formatChanged, pesos, sum } from './text';

/**
 * Resumen de Tarjeta Naranja X como UN gasto por lo que se paga (E1–E4):
 *  - El gasto es "Tarjeta Naranja · resumen <mes>", categoría Tarjetas, con el
 *    vencimiento del resumen e imputado al mes en que vence.
 *  - Los consumos, cuotas y cargos quedan como detalle del gasto (no suman aparte).
 *  - Los dólares se pasan a pesos con la cotización del resumen y el gasto queda
 *    estimado: el monto final se ajusta al pagar (E2 A).
 *  - El resumen trae opciones de pago (total, Plan Z en 3 o 2, pago mínimo): al
 *    importar se elige cuál se va a pagar (E4 B). Por defecto, el total.
 *
 * El texto viene con las columnas alineadas (pdfLayout): la columna del importe
 * ($ o U$S) se decide por la posición del número respecto del encabezado.
 */
const HEADER = /FECHA\s+TARJETA\s+CUPON\s+DETALLE\s+CUOTA\/PLAN\s+\$\s+U\$S/;
const DETAIL = /^\s*(\d{2}\/\d{2}\/\d{2})\s+(.*?)\s+([\d.]+,\d{2})\s*$/;
const CARD = /^(Naranja X|NX Visa|NX Mastercard|NX Master|NX Amex|Visa|Mastercard|Amex)\s+/;
const INSTALLMENT = /^(\d{2}\/\d{2}|\d{2}|Zeta|Deb\.Aut\.)$/i;
const PLAN_Z_INSTALLMENT = /^ZETA\s+[A-Z]{3}\/\d{2}$/i;
const AMOUNT_AT_END = /([\d.]+,\d{2})\s*$/;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const CARD_CHARGES_GROUP = 'Cargos de la tarjeta';

export const naranjaStatementParser: StatementParser = {
  issuer: 'naranja',
  displayName: 'Tarjeta Naranja',
  canParse: (text) => /naranja/i.test(text) && HEADER.test(text),
  parse(text): ParsedStatement {
    const due = dateOf(text, /vence el (\d{2}\/\d{2}\/\d{2,4})\./i);
    const totals = /^\s*Total\s*\n\s*\$\s*([\d.,]+)(?:\s*\+\s*u\$s\s*([\d.,]+))?/im.exec(text);
    if (!due || !totals) throw formatChanged('Tarjeta Naranja', 'el vencimiento o el total del resumen');
    const total = parseAmount(totals[1]) ?? 0;
    const totalUsd = parseAmount(totals[2] ?? '0') ?? 0;
    const rate = amountOf(text, /u\$s1\s*=\s*\$\s*([\d.,]+)/i);
    const number = capture(text, /RESUMEN N[º°o]\s*(\d+)/i) ?? due;
    const closingDM = capture(text, /resumen actual cerr[oó] el (\d{2}\/\d{2})/i);
    const closing = closingDM ? closingDate(closingDM, due) : due;

    const details = readDetails(text, rate);
    if (!details.length) throw formatChanged('Tarjeta Naranja', 'el detalle de consumos');

    const warnings: string[] = [];
    const pesosSum = sum(details.filter((d) => d.usdAmount === null).map((d) => d.amount));
    if (Math.abs(pesosSum - total) > 1) {
      warnings.push(`La suma del detalle (${pesos(pesosSum)}) no coincide con el total del resumen (${pesos(total)}). Revisá antes de cargar.`);
    }
    const usdSum = sum(details.filter((d) => d.usdAmount !== null).map((d) => d.usdAmount!));
    if (Math.abs(usdSum - totalUsd) > 0.01) {
      warnings.push(`Los consumos en dólares leídos no suman u$s ${usd(totalUsd)} como dice el resumen.`);
    }
    if (totalUsd && !rate) warnings.push('El resumen no trae la cotización del dólar: los dólares no se suman al monto.');
    const usdInPesos = rate ? round2(totalUsd * rate) : 0;
    if (totalUsd && rate) {
      warnings.push(`Incluye u$s ${usd(totalUsd)} a ${pesos(rate)} (cotización del resumen). Queda estimado: el monto puede cambiar al pagar.`);
    }

    const monthName = MONTHS[Number(due.slice(5, 7)) - 1];
    return {
      issuer: 'naranja',
      title: 'Resumen Tarjeta Naranja',
      kind: 'card_statement',
      reference: number,
      dueDate: due,
      total,
      totalUsd: totalUsd || undefined,
      usdRate: rate,
      items: [
        {
          externalId: `naranja:${number}`,
          description: `Tarjeta Naranja · resumen ${monthName}`,
          amount: round2(total + usdInPesos),
          date: closing,
          dueDate: due,
          periodKey: due.slice(0, 7),
          status: 'pending',
          categoryHint: 'tarjetas',
          matchKeywords: ['naranja'],
          isEstimated: totalUsd > 0,
          raw: { issuer: 'naranja', statement: number, total, totalUsd, rate },
        },
      ],
      details,
      paymentOptions: readPaymentOptions(text, total),
      warnings,
    };
  },
};

/** Consumos de la hoja 2 (titular y adicionales) y "Otros cargos". */
function readDetails(text: string, rate: number | null): StatementDetail[] {
  const details: StatementDetail[] = [];
  let columns: { pesosEnd: number; usdEnd: number } | null = null;
  let group = 'Titular';
  let pendingName: string | null = null;
  let section: 'none' | 'detail' | 'others' = 'none';
  let othersLabel: string | null = null;

  for (const line of text.split('\n')) {
    const holder = /Consumos tarjeta de cr[eé]dito de\s+(.+?)\s*$/i.exec(line);
    if (holder) pendingName = holder[1];
    const role = /,\s*(Titular|Adicional)\s*$/i.exec(line);
    if (role) group = /adicional/i.test(role[1]) ? `Adicional${pendingName ? ` (${pendingName})` : ''}` : 'Titular';

    if (HEADER.test(line)) {
      columns = { pesosEnd: line.search(/\s\$\s/) + 2, usdEnd: line.indexOf('U$S') + 3 };
      section = 'detail';
      continue;
    }
    if (/^\s*Otros\b/.test(line)) section = 'others';
    if (/^\s*Total\s*$/.test(line)) {
      section = 'none';
      continue;
    }
    if (/^\s*Hoja \d+/.test(line)) {
      if (section === 'detail') section = 'none';
      continue;
    }

    if (section === 'detail' && columns) {
      const m = DETAIL.exec(line);
      if (!m) continue;
      const [, dmy, middle, amountText] = m;
      const amount = parseAmount(amountText) ?? 0;
      const end = line.trimEnd().length;
      const isUsd = Math.abs(end - columns.usdEnd) < Math.abs(end - columns.pesosEnd);
      const card = CARD.exec(middle);
      const parts = (card ? middle.slice(card[0].length) : middle).split(/\s{2,}/).map((p) => p.trim()).filter(Boolean);
      const installment = parts.length > 1 && INSTALLMENT.test(parts[parts.length - 1]) ? parts.pop()! : null;
      const first = parts.join(' ');
      const coupon = /^(\d+)\s+(.+)$/.exec(first);
      const rawDetail = coupon ? coupon[2] : first;
      const fee = rawDetail.startsWith('*');
      const detail = rawDetail.replace(/^\*/, '').trim();

      const notes: string[] = [];
      if (card) notes.push(card[1]);
      if (installment?.toLowerCase() === 'zeta') notes.push('Plan Z');
      if (installment?.toLowerCase() === 'deb.aut.') notes.push('débito automático');
      if (isUsd) notes.push(`u$s ${amountText}`);
      if (PLAN_Z_INSTALLMENT.test(detail)) notes.push('cuota de Plan Z de un resumen anterior');

      details.push({
        date: dmyToISO(dmy),
        description: PLAN_Z_INSTALLMENT.test(detail) ? `Cuota Plan Z ${detail.slice(5)}` : fee ? capitalize(detail) : detail,
        amount: isUsd ? (rate ? round2(amount * rate) : 0) : amount,
        usdAmount: isUsd ? amount : null,
        installment: installment && /^\d{2}\/\d{2}$/.test(installment) ? `cuota ${installment.split('/').map(Number).join('/')}` : null,
        group: fee ? CARD_CHARGES_GROUP : group,
        notes: notes.join(' · ') || null,
        isCardCharge: fee,
      });
      continue;
    }

    if (section === 'others') {
      const amountMatch = AMOUNT_AT_END.exec(line);
      const label = line.replace(AMOUNT_AT_END, '').replace(/^\s*Otros\s+/, '').replace(/^\s*cargos:\s*/, '').trim();
      if (!amountMatch) {
        if (label) othersLabel = label;
        continue;
      }
      const concept = label.startsWith('(') || !label ? (othersLabel ?? 'Otros cargos') : label;
      othersLabel = null;
      details.push({
        date: null,
        description: /^IVA/i.test(concept) ? 'IVA' : /sellos/i.test(concept) ? 'Impuesto de sellos' : concept,
        amount: parseAmount(amountMatch[1]) ?? 0,
        usdAmount: null,
        installment: null,
        group: CARD_CHARGES_GROUP,
        notes: label.startsWith('(') ? label.replace(/[()]/g, '') : null,
        isCardCharge: true,
      });
    }
  }
  return details;
}

/** "¿Cuánto querés pagar?": total, Plan Z en 3, Plan Z en 2 y la menor entrega. */
function readPaymentOptions(text: string, total: number): PaymentOption[] {
  const options: PaymentOption[] = [{ id: 'total', label: 'Total', amount: total, plusUsd: true, detail: null }];
  const lines = text.split('\n');
  const header = lines.findIndex((l) => /TOTAL\b.*LA MENOR ENTREGA/i.test(l));
  if (header < 0) return options;
  const hasPlanZ = /PLAN Z EN/i.test(lines[header]);
  const amountsLine = lines.slice(header + 1, header + 5).find((l) => (l.match(/\$[\d.,]+/g) ?? []).length >= 2);
  const amounts = (amountsLine?.match(/\$([\d.,]+)/g) ?? []).map((a) => parseAmount(a) ?? 0);
  const block = lines.slice(header, header + 16).join('\n');
  const cuotas = [...block.matchAll(/y (\d+) cuotas? de \$([\d.,]+)/gi)].map((m) => ({ n: Number(m[1]), amount: m[2] }));

  if (hasPlanZ && amounts.length >= 3) {
    const z = cuotas.find((c) => c.n === 2);
    options.push({ id: 'plan_z_3', label: 'Plan Z en 3', amount: amounts[1], plusUsd: true, detail: z ? `y 2 cuotas de $${z.amount} sin interés` : null });
  }
  const z2 = /Plan Z en 2:\s*\$([\d.,]+)(?:\s*\+\s*u\$s\s*[\d.,]+)?\s*y 1 cuota de \$([\d.,]+)/i.exec(text);
  if (z2) {
    options.push({ id: 'plan_z_2', label: 'Plan Z en 2', amount: parseAmount(z2[1]) ?? 0, plusUsd: true, detail: `y 1 cuota de $${z2[2]} sin interés` });
  }
  const minimum = amounts[amounts.length - 1];
  if (amounts.length >= 2 && minimum && minimum < total) {
    const fin = cuotas.find((c) => c.n !== 2 || !hasPlanZ);
    // La menor entrega ya incluye los dólares pesificados.
    options.push({ id: 'minimum', label: 'Pago mínimo', amount: minimum, plusUsd: false, detail: fin ? `y ${fin.n} cuotas de $${fin.amount} con interés` : null });
  }
  return options;
}

/** "27/11" con vencimiento 2026-12-10 → "2026-11-27" (el cierre es antes del vencimiento). */
function closingDate(dm: string, dueISO: string): string {
  const [d, m] = dm.split('/').map(Number);
  let year = Number(dueISO.slice(0, 4));
  if (m > Number(dueISO.slice(5, 7))) year -= 1;
  return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const usd = (value: number) => value.toFixed(2).replace('.', ',');

function capitalize(value: string): string {
  const lower = value.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
