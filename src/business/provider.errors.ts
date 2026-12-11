export class ProviderDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class ProviderNotFoundError extends ProviderDomainError {
  constructor(id: number) {
    super(`El proveedor ${id} no existe.`);
  }
}

export class ProviderRfcAlreadyExistsError extends ProviderDomainError {
  constructor(rfc: string) {
    super(`Ya existe un proveedor registrado con el RFC ${rfc}.`);
  }
}

export class InvalidProviderFieldError extends ProviderDomainError {
  constructor(field: string, reason: string) {
    super(`Campo '${field}' inválido: ${reason}.`);
  }
}
