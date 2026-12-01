import { AdapterNotImplementedError } from '../../../application/ports/ExpenseIngestionAdapter';
import type { BankApiGateway } from './ApiBankAdapter';
import type { PdfTextExtractor } from './PdfParserAdapter';
import type { ScrapingGateway } from './WebScrapingAdapter';

/**
 * Implementaciones "nulas" de los gateways externos. Permiten registrar los
 * adaptadores automáticos hoy (firma estable, UI preparada) y reemplazarlas
 * por las reales — Edge Functions de Supabase — sin tocar nada más.
 */
export const unavailableScrapingGateway: ScrapingGateway = {
  scrape: async () => {
    throw new AdapterNotImplementedError('scraping');
  },
};

export const unavailableBankGateway: BankApiGateway = {
  fetchTransactions: async () => {
    throw new AdapterNotImplementedError('bank_api');
  },
};

export const unavailablePdfExtractor: PdfTextExtractor = {
  extractText: async () => {
    throw new AdapterNotImplementedError('pdf');
  },
};
