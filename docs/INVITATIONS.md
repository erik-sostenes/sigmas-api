# Flujo de Invitación de Usuarios, Roles y Actividades (Clerk + MariaDB)

Este documento describe el contrato entre el frontend (`SIGMAS`) y el backend (`sigmas-api`) para enviar, listar, cancelar y reintentar invitaciones desde el panel de Administración, y para dar de alta en MariaDB al usuario que acepta la invitación (webhook de Clerk o sincronización al iniciar sesión).

Las reglas generales de roles están en [`BUSINESS_RULES.md`](BUSINESS_RULES.md). Los cambios de contrato se registran en [`API_CHANGES.md`](API_CHANGES.md).

---

## 1. Reglas de negocio y fuente de verdad

1. **Quién administra**: solo el **super admin** gestiona invitaciones. El super admin existe únicamente en Clerk, con `rol: "super_admin"` en su metadata; no se registra en la tabla `users`. `SuperAdminGuard` lo valida leyendo la metadata del token de sesión.
2. **Fuente de verdad de roles**: la tabla `roles` en MariaDB (cargada desde `db/inserts.sql`) define los códigos estables (`code`), las etiquetas (`name`) y qué exige cada rol:
   | `code` | `name` (etiqueta) | `requiresActivities` | `requiresComponent` |
   |---|---|---|---|
   | `solicitante` | Solicitante | `false` | `false` |
   | `lider_actividad` | Líder de actividad | `true` | `false` |
   | `lider_componente` | Líder de componente | `false` | `true` |
   | `suficiencia_presupuestal` | Suficiencia presupuestal | `false` | `false` |
   | `recursos_materiales` | Recursos materiales y servicios | `false` | `false` |
   | `servicios_administrativos` | Servicios administrativos | `false` | `false` |
   | `super_admin` | Super Administrador | `false` | `false` |

   Los `id` numéricos dependen del orden de inserción; el frontend debe tomarlos de `GET /api/v1/roles` y no escribirlos a mano.
3. **Roles que no se pueden invitar o que tienen un solo titular**:
   - `super_admin` no se puede asignar por invitación (`400`, `InvitationRoleNotAllowedError`).
   - `suficiencia_presupuestal` y `servicios_administrativos` solo pueden tener una persona activa. Si ya la tienen, la invitación se rechaza (`409`, `InvitationRoleAlreadyOccupiedError`).
4. **Múltiples roles por usuario**: un usuario puede tener uno o más roles en `user_roles` (por ejemplo, `[solicitante, lider_actividad]`).
5. **Actividades** (`activityIds`):
   - Si algún rol seleccionado tiene `requiresActivities: true` (`lider_actividad`), es obligatorio enviar **al menos una** actividad.
   - Si ningún rol las requiere, `activityIds` debe omitirse o enviarse vacío (`[]`).
   - Una actividad **solo puede tener un líder**, pero un líder puede tener varias actividades. Una actividad cuenta como ocupada si ya está en `user_activities` o en otra invitación pendiente.
6. **Componente** (`componentId`):
   - Si algún rol tiene `requiresComponent: true` (`lider_componente`), es obligatorio enviar `componentId`; y si se envía `componentId`, es obligatorio incluir ese rol.
   - Un componente **solo puede tener un líder**. Cuenta como ocupado si ya está en `users.component_id` o en otra invitación pendiente.
7. **Un correo, una invitación**: no se puede invitar a un correo que ya es usuario ni a uno que ya tiene una invitación pendiente.
8. **Protección contra sobrescritura de líderes**: ni el endpoint de invitación ni el alta del usuario reasignan en silencio una actividad o un componente que ya tiene líder. El backend responde `409 Conflict`.

---

## 2. Contrato de Endpoints

Todos los endpoints de `/api/v1/invitations` requieren `Authorization: Bearer <clerk_session_token>` válido (`ClerkAuthGuard`, que además bloquea a los usuarios marcados como inactivos en MariaDB) con `rol: "super_admin"` en su metadata (`SuperAdminGuard`). Sin token válido responden `401`; sin el rol, `403`.

### 2.1 Catálogos para el formulario de invitación

No hay un endpoint único de catálogos. El formulario usa los catálogos generales, disponibles para cualquier usuario autenticado:

| Catálogo | Ruta |
|---|---|
| Departamentos | `GET /api/v1/departments` |
| Roles | `GET /api/v1/roles` (ver 2.6) |
| Componentes | `GET /api/v1/components` |
| Actividades | `GET /api/v1/activities` o `GET /api/v1/activities/component/:componentId` |

> `components` y `activities` aceptan `?withLeader=true`, que **filtra** y devuelve solo los que ya tienen un líder activo. No indica quién está libre para una invitación: esa validación la hace el backend al crear la invitación (`409`).

---

### 2.2 Crear y enviar invitación

- **Método y ruta**: `POST /api/v1/invitations`
- **Body**:
  | Campo | Tipo | Obligatorio | Notas |
  |---|---|---|---|
  | `email` | `string` | Sí | Se guarda en minúsculas y sin espacios. |
  | `firstName` | `string` | Sí | Máximo 80 caracteres. |
  | `lastName` | `string` | Sí | Máximo 80 caracteres. |
  | `departmentId` | `number` | Sí | Entero mayor a 0. |
  | `title` | `string` | Sí | Máximo 30 caracteres (p. ej. `Ing.`). |
  | `roleIds` | `number[]` | Sí | Al menos uno. Ya no se acepta `roleCodes`. |
  | `activityIds` | `number[]` | Según el rol | Ver regla 5. |
  | `componentId` | `number` | Según el rol | Ver regla 6. |

#### Ejemplo A: solicitante que NO es líder
```json
{
  "email": "ana.torres@itsoeh.edu.mx",
  "firstName": "Ana",
  "lastName": "Torres",
  "departmentId": 3,
  "title": "Mtra.",
  "roleIds": [1]
}
```

#### Ejemplo B: solicitante que también es líder de actividad
```json
{
  "email": "bernardo.angeles@itsoeh.edu.mx",
  "firstName": "Bernardo",
  "lastName": "Ángeles Cruz",
  "departmentId": 11,
  "title": "Ing.",
  "roleIds": [1, 2],
  "activityIds": [10, 15]
}
```

#### Ejemplo C: líder de componente
```json
{
  "email": "carla.mendez@itsoeh.edu.mx",
  "firstName": "Carla",
  "lastName": "Méndez",
  "departmentId": 5,
  "title": "Dra.",
  "roleIds": [1, 3],
  "componentId": 2
}
```

*(Los IDs de los ejemplos son ilustrativos. El backend guarda en el `publicMetadata` de Clerk solo datos básicos e IDs numéricos: `firstName`, `lastName`, `departmentId`, `title`, `roleIds`, `activityIds` y, si existe, `componentId`. Después del alta, el backend vuelve a escribir estos datos cuando el admin edita la ficha, cambia roles o hace un relevo; ver `API_CHANGES.md`, "Roles y asignaciones en la metadata de Clerk").*

#### Qué hace el backend
1. Valida todas las reglas de la sección 1.
2. Guarda la invitación en la tabla `invitations` (bloqueando las actividades y el componente para evitar dobles asignaciones).
3. La envía a Clerk con `redirectUrl` = primer origen de `ORIGINS` + `/user-register`, y guarda el `clerk_invitation_id` que devuelve Clerk.
   - Si Clerk ya tiene una invitación pendiente para ese correo (por un intento anterior que sí llegó), la reutiliza y **no** manda otro correo.
   - Si Clerk falla, la invitación queda guardada con `clerkInvitationId: null` ("envío sin confirmar") y se puede reintentar (2.5) o cancelar (2.4).

#### Respuesta exitosa (`201 Created`)
```json
{
  "message": "Invitación enviada correctamente"
}
```

#### Errores posibles
Todos los errores de negocio responden con la forma `{ "statusCode", "error", "message" }`.

| Código HTTP | `error` | Cuándo ocurre |
|---|---|---|
| `400 Bad Request` | `BadRequestException` | El body no cumple el DTO (correo inválido, textos vacíos o muy largos, `roleIds` vacío, tipos incorrectos). |
| `400 Bad Request` | `InvalidInvitationError` | Validación del modelo: correo, nombre, departamento, componente o roles inválidos. |
| `400 Bad Request` | `InvitationRoleNotAllowedError` | Se intentó invitar con el rol `super_admin`. |
| `401 Unauthorized` | `UnauthorizedException` | Falta el token o no es válido. |
| `403 Forbidden` | `ForbiddenException` | El usuario autenticado no es super admin. |
| `409 Conflict` | `InvitationUserAlreadyExistsError` | Ya existe un usuario con ese `email`. |
| `409 Conflict` | `InvitationAlreadyPendingError` | Ya existe una invitación pendiente para ese `email`. |
| `409 Conflict` | `InvitationRoleAlreadyOccupiedError` | `suficiencia_presupuestal` o `servicios_administrativos` ya tienen una persona activa. |
| `409 Conflict` | `InvitationActivityAlreadyHasLeaderError` | Alguna actividad ya tiene líder (usuario o invitación pendiente). |
| `409 Conflict` | `InvitationComponentAlreadyHasLeaderError` | El componente ya tiene líder (usuario o invitación pendiente). |
| `422 Unprocessable Entity` | `InvitationDepartmentNotFoundError` | `departmentId` no existe o está inactivo. |
| `422 Unprocessable Entity` | `InvitationComponentNotFoundError` | `componentId` no existe. |
| `422 Unprocessable Entity` | `InvitationRoleIdsNotFoundError` | Algún ID de `roleIds` no existe. |
| `422 Unprocessable Entity` | `InvitationActivitiesNotFoundError` | Algún ID de `activityIds` no existe. |
| `422 Unprocessable Entity` | `InvitationRequiresActivitiesError` | Un rol requiere actividades y `activityIds` está vacío. |
| `422 Unprocessable Entity` | `InvalidInvitationActivitiesRoleError` | Se enviaron actividades sin un rol que las requiera. |
| `422 Unprocessable Entity` | `InvitationComponentRoleMismatchError` | Se envió `componentId` sin `lider_componente`, o al revés. |
| `502 Bad Gateway` | `ClerkInvitationError` | Clerk rechazó o falló al crear la invitación. |

---

### 2.3 Listar invitaciones pendientes

- **Método y ruta**: `GET /api/v1/invitations`
- **Respuesta (`200 OK`)**: arreglo ordenado de la más reciente a la más antigua.
```json
[
  {
    "id": "6f9a0e40-8b2d-11ef-9a1c-0242ac120002",
    "clerkInvitationId": "inv_2abc...",
    "email": "ana.torres@itsoeh.edu.mx",
    "firstName": "Ana",
    "lastName": "Torres",
    "departmentId": 3,
    "componentId": null,
    "title": "Mtra.",
    "roleIds": [1],
    "activityIds": [],
    "createdAt": "2026-12-09T18:00:00.000Z"
  }
]
```
> Si `clerkInvitationId` es `null`, el envío a Clerk no se confirmó. El frontend lo muestra como "Envío sin confirmar" con el botón **Reintentar**.

Una invitación deja de aparecer cuando se cancela (2.4) o cuando el usuario se registra (sección 3).

---

### 2.4 Cancelar una invitación

- **Método y ruta**: `DELETE /api/v1/invitations/:id`
- **Respuesta**: `204 No Content`.
- **Qué hace**: revoca la invitación en Clerk y la borra de MariaDB. Si `clerkInvitationId` es `null`, busca en Clerk una invitación pendiente con ese correo y la revoca si existe, para que no quede un correo válido sin registro en la base.

| Código HTTP | `error` | Cuándo ocurre |
|---|---|---|
| `404 Not Found` | `InvitationNotFoundError` | No existe una invitación con ese `id`. |
| `409 Conflict` | `InvitationAlreadyAcceptedError` | La invitación ya fue aceptada en Clerk. |
| `502 Bad Gateway` | `ClerkInvitationError` | Clerk falló al buscar o revocar la invitación. |

---

### 2.5 Reintentar el envío a Clerk

- **Método y ruta**: `POST /api/v1/invitations/:id/retry`
- **Respuesta**: `204 No Content`.
- **Qué hace**: solo para invitaciones con `clerkInvitationId: null`. Si Clerk ya tiene una invitación pendiente para ese correo, la reutiliza; si no, la crea. Después guarda el `clerk_invitation_id`.

| Código HTTP | `error` | Cuándo ocurre |
|---|---|---|
| `404 Not Found` | `InvitationNotFoundError` | No existe una invitación con ese `id`. |
| `409 Conflict` | `InvitationAlreadySentError` | La invitación ya tiene `clerkInvitationId`; no hace falta reintentar. |
| `502 Bad Gateway` | `ClerkInvitationError` | Clerk falló otra vez. |

---

### 2.6 Catálogo de roles para usuarios autenticados (`GET /api/v1/roles`)

Permite a cualquier usuario autenticado consultar el catálogo de roles para resolver los `roleIds` (por ejemplo, los que vienen en el token JWT, usando la librería `jose`).

- **Método y ruta**: `GET /api/v1/roles`
- **Autenticación**: `Authorization: Bearer <clerk_session_token>` (cualquier usuario con sesión activa en Clerk).

#### Ejemplo de extracción en Frontend con `jose`:
```typescript
import { decodeJwt } from 'jose';

const token = await getToken();
const claims = decodeJwt(token);

// Extrae los IDs numéricos:
const roleIds = claims.metadata?.roleIds;         // [1, 2]
const activityIds = claims.metadata?.activityIds; // [10]
```

#### Respuesta de `GET /api/v1/roles` (`200 OK`):
Un objeto por cada fila de la tabla `roles` (sección 1), por ejemplo:
```json
[
  {
    "id": 1,
    "code": "solicitante",
    "name": "Solicitante",
    "requiresActivities": false,
    "requiresComponent": false
  },
  {
    "id": 2,
    "code": "lider_actividad",
    "name": "Líder de actividad",
    "requiresActivities": true,
    "requiresComponent": false
  },
  {
    "id": 3,
    "code": "lider_componente",
    "name": "Líder de componente",
    "requiresActivities": false,
    "requiresComponent": true
  }
]
```

---

## 3. Alta del usuario al aceptar la invitación

El usuario se crea en MariaDB **a partir de la invitación guardada en la tabla `invitations`**, buscándola por correo. No se usa `public_metadata` del evento para crear al usuario. Hay dos caminos y los dos usan la misma lógica (`createFromInvitation`):

### 3.1 Webhook de Clerk (`POST /api/v1/user/webhook/clerk`)

- **Evento procesado**: `user.created`. Otros eventos responden `200 OK` con `{ "success": true, "ignored": true }`.
- **Cabeceras requeridas**: `svix-id`, `svix-timestamp`, `svix-signature`. La firma se verifica con `CLERK_WEBHOOK_SIGNING_SECRET`.
- **Correo**: se usa el correo principal de la cuenta (`primary_email_address_id`), no el primero de la lista.
- **Respuestas**:
  | Caso | Respuesta |
  |---|---|
  | Usuario creado | `200` `{ "success": true, "userId": "..." }` |
  | Firma inválida o faltan las cabeceras de Svix | `400` "Firma del webhook inválida" |
  | El evento no trae correo | `200` `{ "success": true, "ignored": true, "reason": "Sin email" }` |
  | No hay invitación para ese correo (p. ej. el super admin creado en Clerk) | `200` `{ "success": true, "ignored": true, "reason": "No hay invitación pendiente" }` |
  | El usuario ya existía | `200` `{ "success": true, "message": "El usuario ya existe. Evento procesado idempotentemente." }` |
  | Una actividad ya tiene otro líder | `409 Conflict` (`ActivityAlreadyHasLeaderError`) y `rollback` completo |
  | El componente ya tiene otro líder | `409 Conflict` (`ComponentAlreadyHasLeaderError`) y `rollback` completo |
  | El rol y el componente no coinciden | `422` (`InvalidUserComponentRoleError`) |
  | Algún campo del usuario no es válido | `400` (`InvalidUserFieldError`) |
- **Transacción**: el usuario, sus roles, sus actividades y el **borrado de la invitación** se hacen en una sola transacción con bloqueo de filas (`FOR UPDATE`). Si algo falla, no se guarda nada y la invitación sigue pendiente. Un reintento del mismo evento ya no encuentra invitación y se ignora.

### 3.2 Sincronización al iniciar sesión (`POST /api/v1/users/me/sync`)

Si el webhook no llegó o falló, al iniciar sesión el frontend (`AuthSync.jsx`) llama a este endpoint. Si el usuario no existe en MariaDB, se crea con su invitación pendiente. Si no hay invitación, responde `403` (`UserNotRegisteredError`). El super admin no pasa por aquí.

### 3.3 Cómo resolver un alta que entra en conflicto (`409 Conflict`)
1. Si la actividad está ocupada y deseas liberarla para reasignarla:
   ```sql
   DELETE FROM user_activities WHERE activity_id = 10;
   ```
2. Una vez liberada, ve al **Clerk Dashboard -> Webhooks -> Endpoints -> tu endpoint**, localiza el evento `user.created` fallido y haz clic en **Replay** (o espera el siguiente reintento automático de Svix). También basta con que el usuario vuelva a iniciar sesión (3.2).
