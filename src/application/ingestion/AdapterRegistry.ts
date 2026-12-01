import type {
  AdapterDescriptor,
  ExpenseIngestionAdapter,
} from '../ports/ExpenseIngestionAdapter';

/**
 * Registro de adaptadores disponibles. Agregar un origen nuevo es:
 *   registry.register(new PdfParserAdapter(...))
 * Sin tocar casos de uso ni pantallas.
 */
export class AdapterRegistry {
  private readonly adapters = new Map<string, ExpenseIngestionAdapter<unknown>>();

  register<TInput>(adapter: ExpenseIngestionAdapter<TInput>): this {
    const { id } = adapter.descriptor;
    if (this.adapters.has(id)) {
      throw new Error(`Ya existe un adaptador registrado con id "${id}"`);
    }
    this.adapters.set(id, adapter as ExpenseIngestionAdapter<unknown>);
    return this;
  }

  get<TInput = unknown>(id: string): ExpenseIngestionAdapter<TInput> {
    const adapter = this.adapters.get(id);
    if (!adapter) throw new Error(`Adaptador de ingesta no registrado: "${id}"`);
    return adapter as ExpenseIngestionAdapter<TInput>;
  }

  has(id: string): boolean {
    return this.adapters.has(id);
  }

  list(): AdapterDescriptor[] {
    return [...this.adapters.values()].map((a) => a.descriptor);
  }
}
