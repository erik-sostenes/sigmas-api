# SIGMAS API (`sigmas-api`)

Reglas de trabajo para el agente en el backend de SIGMAS. Complementa a `CLAUDE.md`, que se mantiene vigente.

## Comunicación y flujo de trabajo

- Responde siempre en español claro (sin tecnicismos innecesarios).
- Si falta contexto o aparece una duda importante, pregunta antes de suponer.
- Si el usuario pide solo revisar, depurar o analizar algo, explica los hallazgos sin modificar código hasta confirmar.
- Antes de modificar comportamiento, endpoints, autenticación o esquema de datos, revisa el código local, quién lo consume y qué se puede romper (incluido el frontend `../sigmas`), y avisa.
- Para cambios chicos y claros, edita directamente; haz el cambio más pequeño que resuelva el problema sin tocar código que ya funciona sin necesidad. Si el cambio es grande o toca arquitectura/esquema de base de datos, propón primero un plan y espera aprobación.
- Si durante una tarea aparece un problema fuera del alcance actual, explícalo y pregunta antes de corregirlo.

## Autorización, pruebas y datos

- **No crees archivos de prueba (`.spec`, `.test`) ni ejecutes tests.**
- Pide visto bueno antes de ejecutar comandos que creen o borren datos reales, reinicien la base de datos o envíen invitaciones/correos.
- Nunca guardes claves, contraseñas ni tokens en el código; usa variables de entorno.
- No uses valores fijos (hardcodeados) en la lógica de negocio: usa catálogos, constantes o variables de entorno.
- No ocultes errores en silencio; propágalos usando los patrones de error del proyecto y cuida siempre la validación de entradas, permisos por rol/Clerk y consultas parametrizadas (prevención de inyección SQL).

## Git y Pull Requests

- Lectura de Git permitida (`status`, `diff`, `log`).
- Puedes crear ramas y commits **solo con visto bueno previo**; el usuario realiza los `push`, merges y creación de PRs.
- No uses `--no-verify` ni `--no-gpg-sign` al hacer commits, y nunca ejecutes `force-push`.
- Ramas y commits en **inglés**; títulos y descripciones de PR en **español**.
- Los PR van siempre contra `dev` (nunca contra `main`, salvo indicación explícita), un PR por tema y commits pequeños.
- Antes de cada commit, revisa `git diff --cached --name-only` y confirma que no estén `.env` ni `.env.development.local`.

## Arquitectura, base de datos y contratos

- **Stack:** NestJS con arquitectura hexagonal (`src/business/` para dominio, casos de uso y puertos; `src/infrastructure/` para controladores, repositorios MariaDB y módulos). Gestor de paquetes: `pnpm`.
- **Finales de línea:** usa siempre **LF** (definido en `.gitattributes`).
- **Código limpio:** reutiliza lo existente antes de crear algo nuevo y no dejes archivos basura ni de prueba.
- **Dependencias:** no instales librerías nuevas si el proyecto ya tiene cómo resolverlo; si hace falta una nueva, pregunta primero.
- **Migraciones (`dbmate`):** para cambios de esquema **no crees migraciones nuevas**; edita la única migración en `db/migrations/` y recrea la base de datos (pidiendo autorización antes).
- **Documentación obligatoria (según `CLAUDE.md`):**
  - Las reglas de negocio de solicitudes de compra (roles, flujo de estados, visibilidad, aprobación de líderes) están en `docs/BUSINESS_RULES.md`. Léelo antes de tocar cualquier módulo de `purchase-request*` y mantenlo actualizado cuando se defina una regla nueva.
  - Todo cambio de contrato de un endpoint (body, respuesta, errores, rutas) debe registrarse en `docs/API_CHANGES.md`, explicando el porqué y lo que debe ajustar el frontend (`../sigmas`).

## Validación antes de cerrar

- Ejecuta `pnpm lint` y `pnpm build` después de tus cambios y confirma que pasen sin errores (no ejecutes suites de tests).
- Nunca desactives reglas de `oxlint` ni debilites validaciones solo para forzar que pase un chequeo. Si algo ya fallaba antes de tus cambios, repórtalo aparte.
- Verifica que los contratos modificados coincidan con `docs/API_CHANGES.md` y `docs/BUSINESS_RULES.md`.
- Al finalizar, informa qué se hizo y verificó, cómo comprobarlo, qué resultado esperar y qué queda pendiente.
