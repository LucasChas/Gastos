/** Columna de una planilla exportada. `money` = número con dos decimales. */
export interface SpreadsheetColumn {
  header: string;
  width?: number;
  type?: 'text' | 'money' | 'number';
}

export interface SpreadsheetSheet {
  name: string;
  columns: SpreadsheetColumn[];
  rows: (string | number | null)[][];
}

export type SpreadsheetFormat = 'xlsx' | 'csv';

export interface EncodedFile {
  bytes: Uint8Array;
  contentType: string;
  extension: string;
}

/** Arma el archivo (Excel o CSV) a partir de las hojas. */
export interface SpreadsheetEncoder {
  encode(sheets: SpreadsheetSheet[], format: SpreadsheetFormat): EncodedFile;
}
