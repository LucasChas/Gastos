import { round2 } from '../../../../domain/services/ExpenseAnalytics';
import { parseAmount } from '../../../../domain/value-objects/parseAmount';
import type { ParsedStatement, StatementItem, StatementParser } from '../PdfParserAdapter';
import { amountOf, capture, dateOf, dmyToISO, formatChanged, pesos, sum } from './text';

/**
 * Resumen de Tarjeta Naranja X, consumo por consumo (D4 B):
 *  - Cada consumo es un gasto con el vencimiento del resumen, imputado al mes en que vence.
 *  - En cuotas se carga sólo la cuota de este resumen (D5 A): "CASA ARIAS (cuota 5/6)".
 *  - Las compras "Zeta" se cargan completas; las cuotas de Plan Z de meses anteriores
 *    ("ZETA NOV/26 02/03") quedan destildadas para no contar dos veces.
 *  - Los consumos en dólares se pasan a pesos con la cotización del resumen y quedan
 *    como estimados: el monto final se ajusta al pagar.
 *  - Comisión, IVA e impuesto de sellos van como gastos de la tarjeta.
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

interface Columns {
  /** Dónde termina el encabezado "$" y dónde "U$S": el importe va en la más cercana. */
  pesosEnd: number;
  usdEnd: number;
}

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

    const items: StatementItem[] = [];
    const usdItems: number[] = [];
    const usedIds = new Map<string, number>();
    const warnings: string[] = [];
    const uniqueId = (base: string) => {
      const n = (usedIds.get(base) ?? 0) + 1;
      usedIds.set(base, n);
      return `naranja:${number}:${n === 1 ? base : `${base}-${n}`}`;
    };
    const base = { dueDate: due, periodKey: due.slice(0, 7), status: 'pending' as const, paidWithCard: true };

    let columns: Columns | null = null;
    let holder: { name: string; additional: boolean } | null = null;
    let pendingHolderName: string | null = null;
    let section: 'none' | 'detail' | 'others' = 'none';
    let othersLabel: string | null = null;

    for (const line of text.split('\n')) {
      const holderMatch = /Consumos tarjeta de cr[eé]dito de\s+(.+?)\s*$/i.exec(line);
      if (holderMatch) pendingHolderName = holderMatch[1];
      const role = /,\s*(Titular|Adicional)\s*$/i.exec(line);
      if (role) holder = { name: pendingHolderName ?? '', additional: /adicional/i.test(role[1]) };

      if (HEADER.test(line)) {
        const dollar = line.search(/\s\$\s/) + 2;
        const usd = line.indexOf('U$S') + 3;
        columns = { pesosEnd: dollar, usdEnd: usd };
        section = 'detail';
        continue;
      }
      if (/^\s*Otros\b/.test(line)) section = 'others';
      if (/^\s*Total\s*$/.test(line) || /^\s*Hoja \d+/.test(line)) {
        if (/^\s*Total\s*$/.test(line)) section = 'none';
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
        const afterCard = card ? middle.slice(card[0].length) : middle;
        const parts = afterCard.split(/\s{2,}/).map((p) => p.trim()).filter(Boolean);
        const installment = parts.length > 1 && INSTALLMENT.test(parts[parts.length - 1]) ? parts.pop()! : null;
        const first = parts.join(' ');
        const coupon = /^(\d+)\s+(.+)$/.exec(first);
        const detail = (coupon ? coupon[2] : first).replace(/^\*/, '').trim();
        const fee = /^\*/.test(coupon ? coupon[2] : first);

        const notes: string[] = [];
        if (card) notes.push(card[1]);
        if (holder?.additional) notes.push(`adicional${holder.name ? ` (${holder.name})` : ''}`);
        if (installment?.toLowerCase() === 'zeta') notes.push('Plan Z');
        if (installment?.toLowerCase() === 'deb.aut.') notes.push('débito automático');

        let concept = fee ? capitalize(detail) : detail;
        const cuota = installment && /^\d{2}\/\d{2}$/.test(installment) ? installment.split('/').map(Number) : null;
        if (cuota && !PLAN_Z_INSTALLMENT.test(detail)) concept += ` (cuota ${cuota[0]}/${cuota[1]})`;

        let pesosAmount = amount;
        let isEstimated = false;
        let skipReason: string | undefined;
        if (isUsd) {
          usdItems.push(amount);
          isEstimated = true;
          if (rate) {
            pesosAmount = round2(amount * rate);
            notes.push(`en dólares: u$s ${amountText} a ${pesos(rate)} (cotización del resumen); el monto puede cambiar al pagar`);
          } else {
            pesosAmount = 0;
            skipReason = `Consumo en dólares (u$s ${amountText}) sin cotización en el resumen: cargalo a mano.`;
          }
        }
        if (PLAN_Z_INSTALLMENT.test(detail)) {
          concept = `Cuota Plan Z ${detail.slice(5)}${cuota ? ` (${cuota[0]}/${cuota[1]})` : ''}`;
          skipReason = 'Cuota de Plan Z: esas compras ya se cargaron completas en su resumen.';
        }

        items.push({
          ...base,
          externalId: uniqueId(coupon?.[1] ?? slug(detail)),
          description: concept,
          amount: pesosAmount,
          date: dmyToISO(dmy) ?? due,
          categoryHint: fee ? 'tarjetas' : undefined,
          notes: notes.join(' · ') || null,
          isEstimated,
          skipReason,
          raw: { issuer: 'naranja', statement: number, coupon: coupon?.[1] ?? null, installment, usd: isUsd ? amount : null },
        });
        continue;
      }

      if (section === 'others') {
        const amountMatch = AMOUNT_AT_END.exec(line);
        const label = line
          .replace(AMOUNT_AT_END, '')
          .replace(/^\s*Otros\s+/, '')
          .replace(/^\s*cargos:\s*/, '')
          .trim();
        if (!amountMatch) {
          if (label) othersLabel = label;
          continue;
        }
        const concept = label.startsWith('(') || !label ? (othersLabel ?? 'Otros cargos') : label;
        othersLabel = null;
        items.push({
          ...base,
          externalId: uniqueId(slug(concept)),
          description: cleanChargeName(concept),
          amount: parseAmount(amountMatch[1]) ?? 0,
          date: due,
          categoryHint: 'tarjetas',
          notes: label.startsWith('(') ? label.replace(/[()]/g, '') : null,
          raw: { issuer: 'naranja', statement: number },
        });
      }
    }

    if (!items.length) throw formatChanged('Tarjeta Naranja', 'el detalle de consumos');

    const pesosSum = sum(items.filter((i) => !(i.raw as { usd: number | null }).usd).map((i) => Number(i.amount)));
    if (Math.abs(pesosSum - total) > 1) {
      warnings.push(`La suma de lo leído (${pesos(pesosSum)}) no coincide con el total del resumen (${pesos(total)}). Revisá antes de cargar.`);
    }
    if (Math.abs(sum(usdItems) - totalUsd) > 0.01) {
      warnings.push(`Los consumos en dólares leídos no suman u$s ${totalUsd.toFixed(2).replace('.', ',')} como dice el resumen.`);
    }
    if (usdItems.length) {
      warnings.push('Hay consumos en dólares: se pasaron a pesos con la cotización del resumen y quedan como estimados. Ajustá el monto al pagar.');
    }

    return {
      issuer: 'naranja',
      title: 'Resumen Tarjeta Naranja',
      kind: 'card_statement',
      reference: number,
      dueDate: due,
      total,
      totalUsd: totalUsd || undefined,
      items,
      warnings,
    };
  },
};

function capitalize(value: string): string {
  const lower = value.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function cleanChargeName(label: string): string {
  if (/^IVA/i.test(label)) return 'IVA de la tarjeta';
  if (/sellos/i.test(label)) return 'Impuesto de sellos';
  return label;
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}
