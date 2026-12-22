import { Inject, Logger } from '@nestjs/common';
import type { Pool, PoolConnection } from 'mariadb';
import { MARIADB_POOL } from './mariadb.connection';
import { LockTimeoutError } from './mariadb.errors';

export type Row = Record<string, any>;
export type Tx = PoolConnection;
type TransactionLock = { name: string; timeoutSeconds: number };

export abstract class MariaDBRepository<T> {
  constructor(@Inject(MARIADB_POOL) protected readonly pool: Pool) {}

  protected abstract toDomain(row: Row): T;

  protected async searchOne(
    sql: string,
    params: unknown[] = [],
  ): Promise<T | null> {
    const rows = await this.query(sql, params);

    return rows.length && rows[0] ? this.toDomain(rows[0]) : null;
  }

  protected async searchMany(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const rows = await this.query(sql, params);

    return rows.map((row) => this.toDomain(row));
  }

  // INSERT ... RETURNING / UPDATE / DELETE
  protected async execute(sql: string, params: unknown[] = []): Promise<Row[]> {
    return (await this.pool.execute(sql, params)) as Row[];
  }

  private async query(sql: string, params: unknown[]): Promise<Row[]> {
    return (await this.pool.execute(sql, params)) as Row[];
  }

  protected placeholders(values: unknown[]): string {
    return values.map(() => '?').join(', ');
  }

  // Patrón LIKE de "contiene": escapa \, % y _ para que se busquen como texto.
  protected containsPattern(term: string): string {
    return `%${term.replace(/[\\%_]/g, '\\$&')}%`;
  }

  protected async withTransaction<R>(
    fn: (tx: Tx) => Promise<R>,
    lock?: TransactionLock,
  ): Promise<R> {
    const conn = await this.pool.getConnection();
    let reusable = true;
    let lockName: string | undefined;
    try {
      if (lock) {
        // Si se pierde la respuesta de GET_LOCK, descartar la sesión.
        reusable = false;
        const [row] = await this.executeOn(
          conn,
          "SELECT GET_LOCK(CONCAT(DATABASE(), '.', ?), ?) AS acquired",
          [lock.name, lock.timeoutSeconds],
        );
        reusable = true;
        if (Number(row.acquired) !== 1) throw new LockTimeoutError();
        lockName = lock.name;
      }
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (error) {
      try {
        await conn.rollback();
      } catch {
        reusable = false;
      }
      throw error;
    } finally {
      if (reusable) await this.releaseConnection(conn, lockName);
      else conn.destroy();
    }
  }

  private async releaseConnection(conn: Tx, lockName?: string): Promise<void> {
    // GET_LOCK pertenece a la sesión y sobrevive al commit y al rollback.
    try {
      if (lockName) {
        const [row] = await this.executeOn(
          conn,
          "SELECT RELEASE_LOCK(CONCAT(DATABASE(), '.', ?)) AS released",
          [lockName],
        );
        if (Number(row.released) !== 1) {
          conn.destroy();
          return;
        }
      }
      await conn.release();
    } catch {
      // Nunca devolver al pool una sesión que podría conservar el bloqueo.
      conn.destroy();
      Logger.warn(
        'No se pudo devolver la conexión de MariaDB al pool.',
        MariaDBRepository.name,
      );
    }
  }

  protected async executeOn(
    tx: Tx,
    sql: string,
    params: unknown[] = [],
  ): Promise<Row[]> {
    return (await tx.execute(sql, params)) as unknown as Row[];
  }
}
