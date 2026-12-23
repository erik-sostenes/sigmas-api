# sigmas-api

Backend de SIGMAS: API REST en NestJS con MariaDB y autenticación con Clerk. El frontend vive en `../sigmas`.

Las reglas de negocio están en [`docs/BUSINESS_RULES.md`](./docs/BUSINESS_RULES.md) y el contrato de cada endpoint en [`docs/API_CHANGES.md`](./docs/API_CHANGES.md).

## Puesta en marcha

### 1. Clonar e instalar dependencias

```bash
git clone git@github.com:erik-sostenes/sigmas-api.git
cd sigmas-api
pnpm install
```

### 2. Configurar variables de entorno

Crea un archivo `.env` en la raíz del proyecto (puedes basarte en `.env.example`):

```env
DATABASE_URL=mysql://sigmas_user:cambia_esta_clave@localhost:3308/sigmas
MARIADB_ROOT_PASSWORD=cambia_esta_clave_root
MARIADB_PASSWORD=cambia_esta_clave
PORT=3000
ORIGINS=http://localhost:5173
CLERK_SECRET_KEY=sk_test_reemplaza_con_tu_clave
CLERK_WEBHOOK_SIGNING_SECRET=whsec_reemplaza_con_tu_secreto
```

`docker compose` lee `MARIADB_ROOT_PASSWORD` y `MARIADB_PASSWORD` de este mismo `.env`; las contraseñas ya no se escriben en `compose.yaml`. La contraseña de `DATABASE_URL` debe ser la misma que `MARIADB_PASSWORD`. El usuario, la base de datos y el puerto (`3308` local mapeado al `3306` del contenedor) siguen en `compose.yaml`: si los cambias allí, cámbialos también aquí. Las contraseñas solo se aplican la primera vez que se crea el volumen; si ya tienes la base, usa las contraseñas con las que se creó.

> **Importante:** el esquema de la URL debe ser `mysql://` (no `mariadb://`), porque es el que reconoce `dbmate`. La API usa la misma variable y funciona igual con ese esquema.

Si el usuario o la contraseña tienen caracteres especiales (`@`, `:`, `/`, etc.), deben ir codificados en formato URL (por ejemplo, `@` se escribe `%40`).

### 3. Levantar la base de datos

```bash
docker compose up -d
```

Esto inicia un contenedor `sigmas-mariadb` (MariaDB 11) expuesto en el puerto local `3308` (`3308:3306`), con la base de datos `sigmas` y el usuario `sigmas_user` ya creados. Los datos se guardan en el volumen `mariadb_data`, así que sobreviven a reinicios del contenedor.

### 4. Crear las tablas y cargar los catálogos

```bash
dbmate up
docker exec -i sigmas-mariadb sh -c 'mariadb -u sigmas_user -p"$MARIADB_PASSWORD" sigmas' < db/inserts.sql
```

`dbmate up` crea las tablas de `db/migrations/` (y la base de datos, si no existe). Después, `db/inserts.sql` carga los catálogos: departamentos, roles, componentes, actividades, partidas, etc.

### 5. Compilar, levantar en desarrollo y exponer con ngrok

```bash
pnpm run build
pnpm run start:dev
```

Para recibir el webhook `user.created` de Clerk en desarrollo local, expón el puerto `3000` con `ngrok`:

```bash
ngrok http 3000
```

Consulta el contrato completo de los endpoints de catálogos, invitaciones y webhook en [`docs/INVITATIONS.md`](./docs/INVITATIONS.md).

## Base de datos y migraciones (dbmate)

`dbmate` es una herramienta de migraciones que no depende del lenguaje: cada migración es un archivo `.sql` con una parte para aplicarla (`up`) y otra para revertirla (`down`). Lee la conexión desde `DATABASE_URL` (también del archivo `.env`) y lleva el registro de las migraciones ya aplicadas en una tabla llamada `schema_migrations`.

### Comandos

| Comando         | Descripción                                                |
| --------------- | ---------------------------------------------------------- |
| `dbmate up`     | Crea la base de datos si no existe y aplica las pendientes |
| `dbmate status` | Lista las migraciones aplicadas y las pendientes           |
| `dbmate down`   | Revierte la última migración aplicada                      |
| `dbmate wait`   | Espera a que la base de datos acepte conexiones            |
| `dbmate drop`   | Elimina la base de datos completa (solo para desarrollo)   |

### Cambios al esquema

El proyecto tiene **una sola migración**: `db/migrations/20261027165413_schemas.sql`. No se crean migraciones nuevas. Para cambiar el esquema:

1. Edita esa migración (la parte `-- migrate:up` y, si aplica, la parte `-- migrate:down`).
2. Recrea la base y vuelve a cargar los catálogos (siguiente sección). Esto también se hace en el servidor al desplegar.

### Empezar de cero

Para borrar todo y recrear la base de datos:

```bash
dbmate drop
dbmate up
docker exec -i sigmas-mariadb sh -c 'mariadb -u sigmas_user -p"$MARIADB_PASSWORD" sigmas' < db/inserts.sql
```

Para borrar también los datos del contenedor (el volumen):

```bash
docker compose down -v
docker compose up -d
dbmate wait
dbmate up
docker exec -i sigmas-mariadb sh -c 'mariadb -u sigmas_user -p"$MARIADB_PASSWORD" sigmas' < db/inserts.sql
```

## Scripts disponibles

| Script             | Descripción                                                  |
| ------------------ | ------------------------------------------------------------ |
| `pnpm start:dev`   | Modo desarrollo: recompila y reinicia el servidor al guardar |
| `pnpm start`       | Arranca el servidor sin recompilar al guardar                |
| `pnpm start:debug` | Modo desarrollo con el depurador de Node                     |
| `pnpm build`       | Compila el proyecto a `dist/`                                |
| `pnpm start:prod`  | Ejecuta la versión compilada (`dist/main.js`)                |
| `pnpm lint`        | Revisa el código con oxlint                                  |
| `pnpm format`      | Formatea el código con Prettier                              |
| `pnpm test`        | Ejecuta las pruebas con Jest (archivos `*.spec.ts`)          |

Los comandos de `dbmate` están descritos en la sección de migraciones.

## Producción

```bash
pnpm install --frozen-lockfile
dbmate up
pnpm build
pnpm start:prod
```

La API lee las variables de `.env` (o del entorno, si la plataforma las inyecta). Las credenciales de `compose.yaml` son solo para desarrollo local: no las uses en producción.

## Estructura del proyecto

Arquitectura hexagonal: el negocio no depende de NestJS, MariaDB ni Clerk.

```
.
├── compose.yaml          # MariaDB local con Docker
├── db
│   ├── migrations        # Migración única del esquema (dbmate)
│   └── inserts.sql       # Catálogos iniciales
├── docs                  # Reglas de negocio y contrato de la API
└── src
    ├── business          # Modelos, lógica, puertos y errores por dominio
    ├── infrastructure
    │   ├── clerk         # Repositorios que hablan con Clerk
    │   ├── controllers   # Controladores, DTO, guards y filtros de errores
    │   ├── mariadb       # Repositorios de MariaDB
    │   └── xlsx          # Generación de documentos en Excel
    ├── *.module.ts       # Un módulo de NestJS por dominio
    └── main.ts           # Punto de entrada
```

## Problemas frecuentes

**`dbmate` no se conecta (`connection refused`)**
El contenedor puede no haber terminado de arrancar. Revisa `docker compose ps`, espera unos segundos o usa `dbmate wait`.

**`dbmate` dice `unsupported driver` o no encuentra la base de datos**
Revisa que `DATABASE_URL` empiece con `mysql://` y que exista el `.env` en la raíz del proyecto.

**Puerto 3308 ocupado**
Ya tienes otro servicio en ese puerto. Cambia el puerto en `compose.yaml` (por ejemplo `"3309:3306"`) y en el `DATABASE_URL`.
