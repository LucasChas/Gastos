/**
 * Textos SINTÉTICOS de facturas y resúmenes: misma estructura y columnas que los
 * PDF reales (como los devuelve la Edge Function `pdf-text`), con datos inventados.
 * Los PDF reales nunca se suben al repositorio.
 */
const at = (text: string, col: number) => ' '.repeat(Math.max(0, col - text.length));
/** Arma una línea poniendo cada fragmento a partir de la columna indicada. */
function line(...parts: [number, string][]): string {
  let out = '';
  for (const [col, text] of parts) out += (out.length ? at(out, col) || '   ' : ' '.repeat(col)) + text;
  return out;
}
/** Importe alineado a la derecha terminando en `end`. */
const right = (prefix: string, value: string, end: number) => prefix + ' '.repeat(Math.max(3, end - prefix.length - value.length)) + value;

const PESOS_END = 130;
const USD_END = 142;
const detail = (date: string, card: string, coupon: string, text: string, cuota: string, amount: string, usd = false) =>
  right(line([19, date], [28, card], [43 - coupon.length + 6, coupon + ' ' + text], [96, cuota]), amount, usd ? USD_END : PESOS_END);

export const NARANJA_TEXT = [
  line([10, 'TITULAR DE PRUEBA']),
  line([130, 'Hoja 1']),
  line([25, 'Tu total a pagar es']),
  line([25, '$161.500,00 + u$s2,00']),
  line([25, 'y vence el 10/12/26.']),
  line([25, '(A) Incluye los dólares pesificados a u$s1=$1.500,00.']),
  line([25, 'TOTAL'], [60, 'PLAN Z EN 3'], [95, 'LA MENOR ENTREGA (A)']),
  line([25, '$161.500,00 + u$s2,00'], [60, '$60.000,00'], [95, '$20.000,00']),
  line([60, 'y 2 cuotas de $51.000,00'], [95, 'y 6 cuotas de $28.000,00']),
  line([25, 'También podés pagar en Plan Z en 2: $90.000,00 + u$s2,00 y 1 cuota de $75.000,00']),
  line([130, 'Hoja 2']),
  line([6, 'Detalle de Consumos tarjeta de crédito de Ana']),
  line([18, 'ANA PRUEBA, Titular']),
  line([19, 'FECHA    TARJETA        CUPON DETALLE'], [96, 'CUOTA/PLAN'], [125, '$'], [136, 'U$S']),
  detail('07/08/26', 'Naranja X', '190', 'HELADERA SA', '05/06', '50.000,00'),
  detail('10/11/26', 'Naranja X', '355025', 'ZETA NOV/26', '02/03', '30.000,00'),
  detail('12/11/26', 'Naranja X', '6843', 'SUPER CENTRO', 'Zeta', '40.000,00'),
  detail('20/11/26', 'Naranja X', '44922', 'SEGURO AUTO 0001', 'Deb.Aut.', '20.000,00'),
  detail('19/11/26', 'NX Visa', '566966', 'ESTACION SERVICIO', '01', '10.000,00'),
  right(line([19, '27/11/26'], [49, '*COMISION POR MANTENIMIENTO DE CUENTA']), '1.000,00', PESOS_END),
  line([19, 'Consumos tarjeta de crédito de Beto']),
  line([19, '$ 5.000,00 + u$s2,00']),
  line([18, 'BETO PRUEBA, Adicional']),
  line([19, 'FECHA    TARJETA        CUPON DETALLE'], [96, 'CUOTA/PLAN'], [125, '$'], [136, 'U$S']),
  detail('21/11/26', 'Naranja X', '54092', 'LIBRERIA', '01', '5.000,00'),
  detail('24/10/26', 'NX Visa', '574774', 'SERVICIO DIGITAL', 'Deb.Aut.', '2,00', true),
  line([9, 'Otros'], [47, 'IVA Operaciones Identificadas con *']),
  line([7, 'cargos:']),
  right(line([49, '(Base Imponible $1.000,00)']), '210,00', PESOS_END),
  right(line([49, 'Impuesto de Sellos']), '5.290,00', PESOS_END),
  line([19, 'Total']),
  line([19, '$ 161.500,00+ u$s2,00']),
  line([130, 'Hoja 3']),
  line([25, 'El resumen actual cerró el 27/11.']),
  line([25, 'Pago del resumen anterior']),
  line([25, 'FECHA      DETALLE'], [105, '$                U$S']),
  line([25, '10/11/26   PAGO EN PESOS'], [100, '99.000,00']),
  line([25, 'RESUMEN Nº 11112222 EMITIDO EL 27/11.']),
  line([25, 'TARJETA NARANJA S.A.U.']),
].join('\n');

export const EPEC_TEXT = [
  line([104, 'B (18) N° 00026-11111111']),
  line([35, 'Código Postal 5000'], [104, 'CÓRDOBA 13/11/2026   000000']),
  line([36, 'CLIENTE N° 0000001        CONTRATO N° 0000000001']),
  line([3, 'EMPRESA PROVINCIAL DE ENERGÍA DE CÓRDOBA S.A.U.']),
  line([5, 'AÑO: 2026 | BIMESTRE: 5'], [50, 'LIQUIDACIÓN 1'], [78, '2 300 kWh'], [99, 'TOTAL A PAGAR:'], [126, '$ 125.928,90']),
  line([100, 'VENCIMIENTO:'], [130, '25/11/2026']),
  line([74, 'TOTAL FACTURADO EN ESTA LIQUIDACIÓN 1 de 2   33 días      300 kWh']),
].join('\n');

export const PERSONAL_TEXT = [
  line([51, 'Tu Resumen de Servicios'], [119, 'TOTAL A PAGAR:']),
  line([118, 'DEBITO AUTOMATICO']),
  line([29, 'Tu saldo total es de $ 64.437,61 y vence el día 10/12/2026']),
  line([19, 'Recordá que se debita automáticamente de tu cuenta en PERSONAL PAY']),
  line([4, 'TOTAL DE SERVICIOS DEL MES'], [75, '$ 64.437,61']),
  line([16, 'Saldo Anterior'], [80, '$ 66.607,50']),
  line([16, 'Pagos al 27/11'], [79, '$ -66.607,50']),
  line([17, 'TOTAL A PAGAR'], [79, '$ 64.437,61']),
  line([5, 'CLIENTE DE PRUEBA'], [96, 'Factura N°:'], [124, '05000-12345678']),
  line([96, 'Fecha de Emisión :'], [128, '28/11/2026']),
].join('\n');

export const starlink = (owed: string, invoice = 'INV-DF-ARG-1111111-22222-33') =>
  [
    line([92, 'Recibo']),
    line([92, invoice]),
    line([11, 'Calle de Prueba 123'], [92, 'Fecha del recibo: miércoles, 23 de diciembre de']),
    line([11, 'Ciudad, Cordoba X5000'], [92, '2026']),
    line([92, 'Fecha límite de pago: miércoles, 23 de']),
    line([92, 'diciembre de 2026']),
    line([92, 'Cuenta del cliente: ACC-DF-00000000-00000-00']),
    right(line([12, 'Cargos totales']), 'ARS 65.000,00', 125),
    right(line([12, 'Total adeudado']), `ARS ${owed}`, 125),
    line([65, 'Starlink Argentina S.R.L.']),
  ].join('\n');

export const water = (paid: boolean) =>
  [
    line([70, 'Servicio de Agua']),
    line([13, 'Cuenta:'], [37, '00001'], [64, 'Catastro:'], [92, '000000']),
    line([13, 'CUOTA 009/2026'], [54, 'VENCIMIENTOS:'], [92, '11/11/2026'], [123, '18/11/2026']),
    line([13, 'BASICO'], [54, 'TOTAL A PAGAR:'], [92, '$28.841,06'], [123, '$29.178,50']),
    ...(paid ? [line([90, 'Cajero: prueba Nro. Sesión: 02']), line([84, 'Nro. Operación: 00000004 Fecha: 10/11/2026'])] : []),
  ].join('\n');

