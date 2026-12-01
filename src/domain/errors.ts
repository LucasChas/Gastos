export class DomainError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export class ValidationError extends DomainError {
  constructor(readonly issues: Record<string, string>) {
    super(Object.values(issues).join('\n'), 'validation_error');
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends DomainError {
  constructor(entity: string, id: string) {
    super(`${entity} no encontrado: ${id}`, 'not_found');
    this.name = 'NotFoundError';
  }
}
