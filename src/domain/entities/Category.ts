export type CategoryKind = 'fixed' | 'variable';

export interface Category {
  id: string;
  /** null = categoría base del sistema */
  householdId: string | null;
  parentId: string | null;
  slug: string;
  name: string;
  kind: CategoryKind;
  icon: string | null;
  color: string | null;
  sortOrder: number;
  /** Archivada: no se ofrece para gastos nuevos; su historial queda. */
  isArchived?: boolean;
}

/** Categoría base del sistema (compartida por todos los hogares): no se edita ni se archiva. */
export const isSystemCategory = (c: Pick<Category, 'householdId'>) => c.householdId === null;

/** Slugs de las categorías base (ver supabase/seed.sql). */
export const BASE_CATEGORY_SLUGS = {
  services: 'servicios',
  electricity: 'luz',
  water: 'agua',
  gas: 'gas',
  internet: 'internet',
  groceries: 'supermercado',
  creditCards: 'tarjetas',
  taxes: 'impuestos',
  home: 'hogar',
  misc: 'varios',
} as const;

/** 'Celular / Teléfono' → 'celular-telefono'. */
export function slugify(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'categoria'
  );
}

/** Devuelve la categoría raíz (para agrupar Luz/Agua/Gas bajo "Servicios"). */
export function rootCategoryOf(category: Category, byId: ReadonlyMap<string, Category>): Category {
  let current = category;
  const visited = new Set<string>();
  while (current.parentId && !visited.has(current.id)) {
    visited.add(current.id);
    const parent = byId.get(current.parentId);
    if (!parent) break;
    current = parent;
  }
  return current;
}
