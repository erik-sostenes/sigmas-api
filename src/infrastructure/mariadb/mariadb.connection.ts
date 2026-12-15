import { ConfigService } from '@nestjs/config';
import { createPool, type Pool } from 'mariadb';

export const MARIADB_POOL = Symbol('MARIADB_POOL');

const MINUTES_PER_HOUR = 60;

// Desfase de Node respecto a UTC en formato '+HH:MM' (por ejemplo '-06:00').
// Se usa un desfase fijo y no el nombre de la zona porque `SET time_zone` con
// nombre requiere que MariaDB tenga cargadas sus tablas de zonas horarias.
function nodeUtcOffset(): string {
  const offsetMinutes = -new Date().getTimezoneOffset();
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  const hours = Math.floor(absolute / MINUTES_PER_HOUR);
  const minutes = absolute % MINUTES_PER_HOUR;
  return `${sign}${twoDigits(hours)}:${twoDigits(minutes)}`;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

export const mariadbConnection = {
  provide: MARIADB_POOL,
  inject: [ConfigService],
  useFactory: (configService: ConfigService): Pool => {
    const databaseUrl = configService.get<unknown>('DATABASE_URL');

    if (typeof databaseUrl !== 'string' || databaseUrl.trim().length === 0) {
      throw new Error(
        'Configuracion MariaDB: DATABASE_URL debe contener un valor no vacio.',
      );
    }

    let url: URL;
    try {
      url = new URL(databaseUrl);
    } catch {
      throw new Error(
        'Configuracion MariaDB: DATABASE_URL no es una URL valida.',
      );
    }

    if (url.protocol !== 'mysql:' && url.protocol !== 'mariadb:') {
      throw new Error(
        'Configuracion MariaDB: DATABASE_URL debe usar el protocolo mysql:// o mariadb://.',
      );
    }

    const host = url.hostname;
    const user = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);
    const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
    const port = url.port === '' ? 3306 : Number(url.port);

    if (host.length === 0) {
      throw new Error('Configuracion MariaDB: DATABASE_URL no incluye host.');
    }

    if (user.length === 0) {
      throw new Error(
        'Configuracion MariaDB: DATABASE_URL no incluye usuario.',
      );
    }

    if (database.length === 0) {
      throw new Error(
        'Configuracion MariaDB: DATABASE_URL no incluye nombre de base de datos.',
      );
    }

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(
        'Configuracion MariaDB: el puerto de DATABASE_URL debe ser un entero entre 1 y 65535.',
      );
    }

    return createPool({
      host,
      port,
      user,
      password,
      database,
      connectionLimit: 5,
      bigIntAsNumber: true,
      insertIdAsNumber: true,
      allowPublicKeyRetrieval: true,
      // La sesión usa la zona horaria de Node. Sin esto, si la base corre en
      // otra zona (por ejemplo, MariaDB en Docker con UTC), las fechas se leen
      // recorridas por la diferencia entre las dos.
      timezone: nodeUtcOffset(),
    });
  },
};
