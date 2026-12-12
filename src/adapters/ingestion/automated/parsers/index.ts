import type { StatementParser } from '../PdfParserAdapter';
import { naranjaStatementParser } from './NaranjaStatementParser';
import { epecParser, personalParser, starlinkParser, waterParser } from './ServiceBillParsers';

/** PDF que la app sabe leer. Para sumar un proveedor: escribir su parser y agregarlo acá. */
export const STATEMENT_PARSERS: readonly StatementParser[] = [
  naranjaStatementParser,
  epecParser,
  personalParser,
  starlinkParser,
  waterParser,
];

export { epecParser, naranjaStatementParser, personalParser, starlinkParser, waterParser };
