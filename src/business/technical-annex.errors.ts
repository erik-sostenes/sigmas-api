/** Error base de dominio para el módulo de Anexo Técnico. */
export abstract class TechnicalAnnexDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
  }
}

/** Error lanzado cuando no se encuentra un anexo técnico por su ID. */
export class TechnicalAnnexNotFoundError extends TechnicalAnnexDomainError {
  constructor(id: string) {
    super(`El anexo técnico '${id}' no existe.`);
  }
}

/** Error lanzado al intentar crear un segundo anexo técnico para la misma solicitud. */
export class TechnicalAnnexAlreadyExistsError extends TechnicalAnnexDomainError {
  constructor() {
    super('Esta solicitud ya tiene un anexo técnico guardado.');
  }
}

/** Error lanzado cuando la solicitud ya no está en EN_REVISION_RECURSOS. */
export class TechnicalAnnexReadOnlyError extends TechnicalAnnexDomainError {
  constructor(status: string) {
    super(
      `El anexo técnico es de solo lectura porque la solicitud está en estado '${status}'.`,
    );
  }
}

/** Error lanzado cuando la solicitud asociada no es válida o no admite anexo técnico. */
export class TechnicalAnnexRequestInvalidError extends TechnicalAnnexDomainError {
  constructor(message: string) {
    super(message);
  }
}

/** Error lanzado cuando la solicitud tiene más de una fila de distribución (AT-09). */
export class TechnicalAnnexMultipleComponentsError extends TechnicalAnnexDomainError {
  constructor() {
    super(
      'El anexo técnico solo se permite en solicitudes con una sola fila de distribución presupuestal (no se permite VARIOS).',
    );
  }
}

/** Error lanzado cuando los datos capturados del anexo técnico incumplen las reglas de validación. */
export class TechnicalAnnexValidationError extends TechnicalAnnexDomainError {
  constructor(message: string) {
    super(message);
  }
}
