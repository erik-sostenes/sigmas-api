import { SqlError } from 'mariadb';

const MariaDBErrno = {
  DUP_ENTRY: 1062,
  LOCK_DEADLOCK: 1213,
  NO_REFERENCED_ROW: 1452, // foreign key violation to create
  ROW_IS_REFERENCED: 1451, // foreign key violation to delete
} as const;

export function isSqlError(error: unknown): error is SqlError {
  return error instanceof SqlError;
}

export function isDuplicateEntry(error: unknown): boolean {
  return isSqlError(error) && error.errno === MariaDBErrno.DUP_ENTRY;
}

export function isDeadlock(error: unknown): boolean {
  return isSqlError(error) && error.errno === MariaDBErrno.LOCK_DEADLOCK;
}

export class LockTimeoutError extends Error {}

export function isForeignKeyViolation(error: unknown): boolean {
  return isSqlError(error) && error.errno === MariaDBErrno.NO_REFERENCED_ROW;
}

// Nombre del constraint que falló. Útil con FKs compuestas, donde la columna no basta.
export function foreignKeyConstraint(error: unknown): string | null {
  if (!isSqlError(error)) return null;
  const msg = error.sqlMessage ?? error.message ?? '';
  const match = msg.match(/CONSTRAINT `([^`]+)` FOREIGN KEY/i);
  return match ? match[1] : null;
}

export function foreignKeyColumn(error: unknown): string | null {
  if (!isSqlError(error)) return null;
  const msg = error.sqlMessage ?? error.message ?? '';
  const match = msg.match(/FOREIGN KEY \(`([^`]+)`\)/i);
  return match ? match[1] : null;
}
