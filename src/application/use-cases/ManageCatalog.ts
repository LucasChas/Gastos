import { isSystemCategory, type Category } from '../../domain/entities/Category';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import type { RecurringTemplate, RecurringTemplateUpdate } from '../../domain/entities/RecurringTemplate';
import { ValidationError } from '../../domain/errors';
import type {
  CategoryRepository,
  CategoryUpdate,
  PaymentMethodRepository,
  PaymentMethodUpdate,
  RecurringTemplateRepository,
} from '../../domain/repositories';
import { round2 } from '../../domain/services/ExpenseAnalytics';
import type { Period } from '../../domain/value-objects/Period';

/**
 * Administración de categorías propias, medios de pago y gastos fijos.
 * Archivar nunca borra: los gastos ya cargados quedan en el historial.
 */
export class ManageCatalog {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly paymentMethods: PaymentMethodRepository,
    private readonly templates: RecurringTemplateRepository,
  ) {}

  // ---- Categorías ----------------------------------------------------------
  private assertEditable(category: Category) {
    if (isSystemCategory(category)) {
      throw new ValidationError({ category: 'Las categorías del sistema no se pueden editar ni archivar.' });
    }
  }

  async updateCategory(category: Category, changes: CategoryUpdate, siblings: readonly Category[]): Promise<Category> {
    this.assertEditable(category);
    if (changes.name !== undefined) {
      const name = changes.name.trim();
      if (!name || name.length > 40) throw new ValidationError({ name: 'El nombre tiene que tener entre 1 y 40 caracteres.' });
      const taken = siblings.some(
        (c) => c.id !== category.id && c.parentId === category.parentId && c.name.toLowerCase() === name.toLowerCase(),
      );
      if (taken) throw new ValidationError({ name: `Ya existe "${name}" en el mismo lugar.` });
      changes = { ...changes, name };
    }
    return this.categories.update(category.id, changes);
  }

  async setCategoryArchived(category: Category, archived: boolean): Promise<Category> {
    this.assertEditable(category);
    return this.categories.setArchived(category.id, archived);
  }

  // ---- Medios de pago -------------------------------------------------------
  async updatePaymentMethod(id: string, changes: PaymentMethodUpdate): Promise<PaymentMethod> {
    if (changes.name !== undefined && !changes.name.trim()) throw new ValidationError({ name: 'Ingresá un nombre.' });
    for (const key of ['dueDay', 'closingDay'] as const) {
      const day = changes[key];
      if (day != null && (!Number.isInteger(day) || day < 1 || day > 31)) {
        throw new ValidationError({ [key]: 'El día tiene que ser un número entre 1 y 31.' });
      }
    }
    return this.paymentMethods.update(id, changes);
  }

  setPaymentMethodActive(id: string, active: boolean): Promise<PaymentMethod> {
    return this.paymentMethods.setActive(id, active);
  }

  // ---- Gastos fijos ---------------------------------------------------------
  /** Los cambios valen para los próximos meses: el gasto ya pre-cargado no se toca. */
  async updateTemplate(id: string, changes: RecurringTemplateUpdate): Promise<RecurringTemplate> {
    if (changes.estimatedAmount !== undefined) {
      if (!Number.isFinite(changes.estimatedAmount) || changes.estimatedAmount < 0) {
        throw new ValidationError({ estimatedAmount: 'Ingresá un monto válido.' });
      }
      changes = { ...changes, estimatedAmount: round2(changes.estimatedAmount) };
    }
    if (changes.dueDay != null && (!Number.isInteger(changes.dueDay) || changes.dueDay < 1 || changes.dueDay > 31)) {
      throw new ValidationError({ dueDay: 'El día tiene que ser un número entre 1 y 31.' });
    }
    if (changes.concept !== undefined && !changes.concept.trim()) throw new ValidationError({ concept: 'Ingresá un concepto.' });
    return this.templates.update(id, changes);
  }

  /** Pausar: deja de pre-cargarse; se puede reactivar. */
  setTemplateActive(id: string, active: boolean): Promise<RecurringTemplate> {
    return this.templates.setActive(id, active);
  }

  /** Dar de baja: no se pre-carga más después del mes en curso. */
  endTemplate(id: string, currentPeriod: Period): Promise<RecurringTemplate> {
    return this.templates.end(id, currentPeriod);
  }
}
