import { BASE_CATEGORY_SLUGS, type Category } from '../entities/Category';
import { normalizeConcept } from './ExpenseAnalytics';

/**
 * Traduce "pistas" de categoría (slug, nombre o texto libre del proveedor)
 * a una categoría concreta. Permite que un adaptador automático diga
 * "esto es de EDENOR" sin conocer los ids de la base.
 */
const KEYWORDS: Record<string, readonly string[]> = {
  [BASE_CATEGORY_SLUGS.electricity]: ['luz', 'electricidad', 'edenor', 'edesur', 'epec', 'edea', 'energia'],
  [BASE_CATEGORY_SLUGS.water]: ['agua', 'aysa', 'aguas', 'absa'],
  [BASE_CATEGORY_SLUGS.gas]: ['gas', 'metrogas', 'naturgy', 'camuzzi', 'ecogas', 'garrafa'],
  [BASE_CATEGORY_SLUGS.internet]: ['internet', 'fibertel', 'personal', 'telecentro', 'movistar', 'claro', 'wifi'],
  [BASE_CATEGORY_SLUGS.groceries]: ['supermercado', 'super', 'almacen', 'carrefour', 'coto', 'dia', 'jumbo', 'verduleria'],
  [BASE_CATEGORY_SLUGS.creditCards]: ['tarjeta', 'naranja', 'visa', 'mastercard', 'amex', 'cabal', 'resumen'],
  [BASE_CATEGORY_SLUGS.taxes]: ['impuesto', 'tasa', 'abl', 'arba', 'afip', 'arca', 'municipal', 'inmobiliario', 'patente'],
  [BASE_CATEGORY_SLUGS.home]: ['hogar', 'mantenimiento', 'ferreteria', 'plomero', 'electricista', 'pintura', 'expensas'],
};

export class CategoryResolver {
  private readonly bySlug: Map<string, Category>;
  private readonly byId: Map<string, Category>;
  private readonly byName: Map<string, Category>;

  constructor(private readonly categories: readonly Category[]) {
    this.bySlug = new Map(categories.map((c) => [c.slug, c]));
    this.byId = new Map(categories.map((c) => [c.id, c]));
    this.byName = new Map(categories.map((c) => [normalizeConcept(c.name), c]));
  }

  /** Resuelve por id → slug → nombre → palabras clave → 'varios'. */
  resolve(input: { categoryId?: string; categoryHint?: string; concept?: string }): Category | null {
    if (input.categoryId) {
      const byId = this.byId.get(input.categoryId);
      if (byId) return byId;
    }
    for (const text of [input.categoryHint, input.concept]) {
      if (!text) continue;
      const normalized = normalizeConcept(text);
      const direct = this.bySlug.get(normalized) ?? this.byName.get(normalized);
      if (direct) return direct;
      const tokens = new Set(normalized.split(/[^a-z0-9]+/).filter(Boolean));
      for (const [slug, words] of Object.entries(KEYWORDS)) {
        if (words.some((w) => tokens.has(w))) {
          const match = this.bySlug.get(slug);
          if (match) return match;
        }
      }
    }
    return this.bySlug.get(BASE_CATEGORY_SLUGS.misc) ?? this.categories[0] ?? null;
  }
}
