/**
 * Reconstruye líneas de texto "con columnas" a partir de los fragmentos que da
 * pdf.js: agrupa por altura (y), ordena por x y separa columnas con 2+ espacios.
 * Sin dependencias: lo usan la Edge Function y las pruebas locales.
 */
export interface PositionedText {
  str: string;
  x: number;
  /** Coordenada PDF (crece hacia arriba). */
  y: number;
  width: number;
  height: number;
}

export function itemsToLines(items: PositionedText[]): string[] {
  const visible = items.filter((i) => i.str.trim() !== '');
  if (!visible.length) return [];

  // Agrupar por renglón: misma y con tolerancia de ~40 % de la altura de letra.
  const sorted = [...visible].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: PositionedText[][] = [];
  for (const item of sorted) {
    const row = rows[rows.length - 1];
    const tolerance = Math.max(2, (item.height || 8) * 0.4);
    if (row && Math.abs(row[0].y - item.y) <= tolerance) row.push(item);
    else rows.push([item]);
  }

  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    let line = '';
    let end = 0;
    for (const item of row) {
      const charWidth = item.str.length ? item.width / item.str.length : COLUMN_UNIT;
      const gap = item.x - end;
      if (line) {
        if (gap > Math.max(charWidth * 2, 6)) {
          // Columna nueva: se ubica según su x (como `pdftotext -layout`), con al menos 3 espacios.
          const column = Math.round(item.x / COLUMN_UNIT);
          line += ' '.repeat(Math.max(3, column - line.length));
        } else if (gap > charWidth * 0.25 && !line.endsWith(' ') && !item.str.startsWith(' ')) {
          line += ' ';
        }
      } else {
        line = ' '.repeat(Math.max(0, Math.round(item.x / COLUMN_UNIT)));
      }
      line += item.str;
      end = Math.max(end, item.x + item.width);
    }
    return line.replace(/\s+$/, '');
  });
}

/** Ancho (en puntos PDF) de cada "columna" de texto al ubicar fragmentos por su x. */
const COLUMN_UNIT = 4;
