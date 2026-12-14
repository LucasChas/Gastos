/**
 * Release 2.2/2.3 — Extrae el texto de un PDF (factura o resumen) con sus
 * columnas alineadas, para que la app lo interprete con el parser del proveedor.
 *
 * Recibe JSON { pdf: <base64>, password?: string } y devuelve { text, pages }.
 * No guarda nada: el archivo sólo vive en memoria durante la llamada.
 * Requiere sesión (verify_jwt): sólo usuarios de la app pueden usarla.
 */
import { getDocumentProxy } from 'npm:unpdf@2.2.0';
import { itemsToLines, type PositionedText } from '../_shared/pdfLayout.ts';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 30;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  let bytes: Uint8Array;
  let password: string | undefined;
  try {
    const body = await req.json();
    if (typeof body?.pdf !== 'string') return json({ error: 'Falta el PDF' }, 400);
    bytes = fromBase64(body.pdf);
    password = typeof body.password === 'string' ? body.password : undefined;
  } catch {
    return json({ error: 'Pedido inválido' }, 400);
  }
  if (bytes.byteLength > MAX_BYTES) return json({ error: 'El PDF supera los 10 MB' }, 413);
  if (String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') return json({ error: 'El archivo no es un PDF' }, 415);

  try {
    const pdf = await getDocumentProxy(bytes, { password });
    const pages = Math.min(pdf.numPages, MAX_PAGES);
    const lines: string[] = [];
    for (let n = 1; n <= pages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const items: PositionedText[] = [];
      for (const item of content.items) {
        if (!('str' in item)) continue;
        items.push({ str: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height });
      }
      lines.push(...itemsToLines(items), '');
    }
    const text = lines.join('\n');
    if (!text.trim()) {
      return json({ error: 'El PDF no tiene texto (parece una imagen escaneada): cargalo a mano.' }, 422);
    }
    return json({ text, pages });
  } catch (e) {
    const message = (e as Error)?.name === 'PasswordException' ? 'El PDF tiene contraseña.' : 'No se pudo leer el PDF.';
    return json({ error: message }, 422);
  }
});
