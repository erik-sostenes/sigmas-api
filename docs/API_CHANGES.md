# Cambios de API: solicitudes de compra

Bitácora de los cambios de contrato que el frontend tiene que conocer. Cada entrada explica **qué cambió**, **por qué** y **qué tiene que hacer el front**.

- **Rama:** todo lo de este documento ya está en `dev` de `sigmas-api`.
- **Reglas de negocio** (roles, flujo, quién ve qué): [`BUSINESS_RULES.md`](BUSINESS_RULES.md). Léelo primero: todos los cambios de aquí salen de esas reglas.
- **Leyenda:** ✅ ya está en `dev` · 🔜 planeado, el contrato puede cambiar

---

## Resumen para el front

| Endpoint                                                                     | Estado  | Cambio                                                                                                         |
| ---------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/purchase-requests`                                             | ✅      | El body ya **no lleva `requestedBy`**. Solo puede crear quien tiene el rol `solicitante`. Errores nuevos       |
| `GET /api/v1/purchase-requests` y `/:id`                                     | ✅      | **Eliminados.** También se fueron `scope` e `isRequester`                                                      |
| `GET /api/v1/purchase-requests/{mine,leader,sufficiency,resources}` y `/:id` | ✅      | Rutas nuevas, una por sección. La respuesta trae nombres y claves                                              |
| `POST .../leader/:id/rows/:rowId/decision`                                   | ✅      | Nuevo. El líder aprueba o rechaza una fila                                                                     |
| `POST .../sufficiency/:id/decision`                                          | ✅      | Nuevo. Suficiencia autoriza o rechaza (primera revisión)                                                       |
| `POST .../sufficiency/:id/final-decision`                                    | ✅      | Nuevo. Suficiencia aprueba o rechaza los montos finales (segunda revisión)                                     |
| `PUT /api/v1/purchase-requests/mine/:id`                                     | ✅      | Nuevo. El solicitante edita y reenvía una solicitud rechazada antes de `APRUEBA_SUFICIENCIA`                   |
| `POST /api/v1/purchase-requests/resources/:id/reject`                        | ✅      | Nuevo. Recursos Materiales rechaza antes de enviar a 2ª validación (elimina Cuadro/Anexo si existen)           |
| `POST .../sufficiency/:id/final-decision`                                    | ✅      | Actualización. `RECHAZA_SUFICIENCIA_FINAL` deja de ser terminal, elimina Cuadro/Anexo y regresa al solicitante |
| `GET /providers/:id`, `POST /providers`, `PATCH /providers/:id`              | ✅      | Nuevo. Alta desde bandeja, detalle, edición completa y desactivación de proveedores (`recursos_materiales`)     |
| `GET .../review`, `POST .../resources/:id/register-final`, `POST .../review/:id/{authorize-purchase-order,finalize}` y `GET .../review/:id/reverse` | ✅ | Vigente (21-dic). Servicios Administrativos (`Por finalizar` / `En proceso` / `Finalizadas`) ve las 4 modalidades; Mostrador, Invitación y Licitación pasan a `APRUEBA_SUFICIENCIA` y se finalizan directo sin orden de compra |
| `POST .../review/:id/authorize-purchase-order`                               | ✅      | Nuevo (11-dic). Autoriza la orden de compra → `AUTORIZA_ORDEN_COMPRA`; `hasPurchaseOrder` en la vista |
| `productItems` en todas las respuestas                                       | ✅      | Ahora salen **en el orden en que se capturaron**                                                               |
| Campo `history` en todas las respuestas                                      | ✅      | Quién aprobó, rechazó o reenvió (`REENVIADO`), cuándo y por qué                                                |
| Catálogo de estados                                                          | ✅      | Se reincorpora `RECHAZA_RECURSOS` y se reemplazan los 6 estados posteriores por `FINALIZADA`                   |
| `GET /api/v1/comparative-charts/:id/xlsx`                                    | ✅      | Nuevo. Descarga el Cuadro Comparativo en Excel                                                                 |
| `GET /api/v1/purchase-requests/mine/:id/xlsx` | ✅ | Nuevo (14-dic). El solicitante descarga la página 1 de la solicitud en Excel desde `APRUEBA_SUFICIENCIA` |
| `GET /api/v1/purchase-requests/mine/:id/reverse/xlsx` | ✅ | Nuevo (14-dic). El solicitante descarga el reverso (página 2) en Excel cuando ya existe la orden de compra |
| `/api/v1/purchase-orders`                                                    | ✅      | Nuevo. Orden de compra: consultar, generar y descargar en Excel                                                |
| `GET /api/v1/providers/evaluation-report` y `/xlsx`                          | ✅      | Nuevo (14-dic). Vista previa JSON y descarga Excel del Reporte de Evaluación a Proveedores por periodo (`recursos_materiales`) |
| `POST .../resources/:id/register-final` | ✅ | Reemplazado el 21-dic. Aplica a Mostrador, Invitación y Licitación y pasa a `APRUEBA_SUFICIENCIA` (ver entrada 21-dic) |
| `POST .../resources/:id/send-to-sufficiency` | ✅ | Vigente (18-dic). Solo `COMPRA_ADJ_DIRECTA`; el body queda con `componentFinalAmounts` |
| `GET .../mine/:id/form`, `/xlsx`, `/reverse` y `/reverse/xlsx` | ✅ | Vigente (21-dic). Página 1 (`/form` y `/xlsx`) desde `APRUEBA_SUFICIENCIA` en las 4 modalidades; reverso con orden en Adj. directa y en `FINALIZADA` en Mostrador, Invitación y Licitación |
| `GET .../mine/:id/xlsx` y `POST`/`PUT /api/v1/comparative-charts` | ✅ | Corrección (15-dic). La FECHA del Excel y la fecha por omisión del Cuadro Comparativo salen en la hora de México |
| Todas las respuestas con fechas y horas (`createdAt`, `history[].createdAt`, etc.) | ✅ | Corrección (15-dic). Ya no llegan recorridas cuando la base y la API corren en zonas horarias distintas |
| `POST`/`PUT /api/v1/purchase-requests` y `POST`/`PUT /api/v1/comparative-charts` | ✅ | Validación (16-dic, actualizada 20-dic). El precio unitario no puede pasar de `$999,999.9999`. Responde `400` |
| `folio` en todas las respuestas y en los Excel | ✅ | Cambio (20-dic). Folio con al menos 3 dígitos (`001`) que se reinicia cada año; en el RAAS se escribe como texto |
| Todos los importes (body y respuestas) | ✅ | Cambio (20-dic). El dinero acepta hasta 4 decimales; el precio unitario máximo es $999,999.9999 |
| `GET /api/v1/purchase-requests/resources/raas` y `/xlsx` | ✅ | Nuevo (16-dic). Bandeja JSON y descarga Excel del RAAS por periodo (`recursos_materiales`) |
| `GET /api/v1/purchase-requests/resources/raas/preview` | ✅ | Nuevo (17-dic). La hoja del RAAS como datos, para la vista previa antes de descargar (`recursos_materiales`) |
| `PUT /api/v1/purchase-requests/resources/:id/raas-entry` | ✅ | Nuevo (17-dic). Captura de los datos manuales del RAAS por solicitud (`recursos_materiales`) |
| `GET /api/v1/providers/evaluation-report` y `/xlsx` | ✅ | Actualización (16-dic). Los errores del periodo ahora tienen mensajes claros |
| `POST .../resources/:id/register-final` y `send-to-sufficiency` | ✅ | Actualización (18-dic). Mostrador termina con el registro final, sin Anexo, Suficiencia ni orden de compra. Se elimina `PATCH .../resources/:id/counter-purchase` |
| `GET /api/v1/purchase-orders/request/:id` y `POST /api/v1/purchase-orders` | ✅ | Actualización (18-dic). Los precios salen solo del Cuadro: se quitan `priceSource` y `suggestedUnitPrice` del borrador, y `unitPrices`, `iva`, `retentionIva` y `retentionIsr` del body |
| `POST`/`PUT /api/v1/technical-annexes` | ✅ | Cambio (21-dic). `subtotal` es obligatorio y mayor a 0; `subtotal` e `iva` aceptan hasta 4 decimales |
| `POST .../resources/:id/segment` y `PATCH .../purchase-type` | ✅ | Cambio (21-dic). Permite segmentar productos y **distribuciones** (`originalComponents`/`derivedComponents` con cuadre exacto de `estimatedAmount`); el Anexo Técnico original conserva todas sus partidas marcando las movidas con `(<subfolio>)` en columna 8 y el Cuadro Comparativo se divide entre ambos folios |
| `GET .../review`, `POST .../resources/:id/register-final`, `POST .../review/:id/{authorize-purchase-order,finalize}` y `GET .../review/:id/reverse` | ✅ | Cambio (21-dic). Servicios Administrativos ve las 4 modalidades; Mostrador, Invitación y Licitación pasan a `APRUEBA_SUFICIENCIA` y se finalizan directo sin orden de compra |
| `GET /api/v1/purchase-requests/resources` | ✅ | Cambio (21-dic). Nuevos query params opcionales `excludeFinalized=true` y `prioritizeUnclassified=true` para el Panel principal de RMyS |
| `POST`/`PUT /api/v1/technical-annexes` | ✅ | Cambio (21-dic). `itemAssignments[]` acepta `amount?` y permite dividir una partida en varias distribuciones (cuadrando exacto contra `estimatedAmount`); ya no bloquea cuando hay más distribuciones que partidas |
| `PurchaseRequestView.technicalAnnex` y `POST`/`PUT /api/v1/technical-annexes` | ✅ | Cambio (22-dic). Se descarta el Anexo Técnico en `COMPRA_ADJ_DIRECTA` (solo Invitación y Licitación). `technicalAnnex` ahora incluye `subtotal`, `iva`, `total` y `hasSegmentedItems` |
| `technical_annex_items`, `GET /api/v1/technical-annexes/:id`, `PUT .../technical-annexes/:id` y `POST .../segment` | ✅ | Cambio (22-dic). Snapshot en `technical_annex_items` con `ON DELETE SET NULL` y `source_folio` para conservar partidas segmentadas al editar el anexo o al rechazar/reenviar un subfolio. Requiere recrear BD local |
| `GET .../mine/:id/form`, `/mine/:id/xlsx` y `GET .../review/:id/form` | ✅ | Cambio (22-dic). La página 1 incluye `isos` (nombres de las normas ISO) y el Excel las imprime en un recuadro arriba de la justificación |
| `POST .../resources/:id/send-to-sufficiency` y `POST .../review/:id/finalize` | ✅ | Validación nueva (22-dic). No se envía a Suficiencia si el ganador del cuadro no cotizó todos los artículos o su total es $0.00 (`409`); finalizar revisa la orden de compra dentro del bloqueo |
| `GET /api/v1/comparative-charts` | ✅ | Cambio (22-dic). `data[].purchaseType` ahora puede ser `null` cuando el cuadro pertenece a un subfolio segmentado aún sin clasificar |
| `POST .../resources/:id/segment` | ✅ | La segmentación protege las distribuciones de las partidas que permanecen en el folio original y conserva las aprobaciones vigentes del subfolio. |
| Todos los importes y `POST`/`PUT /api/v1/comparative-charts` | ✅ | Validación nueva (22-dic). Tope general `MAX_MONEY_AMOUNT` (`$9,999,999,999.9999`), fechas estrictas `YYYY-MM-DD` en Cuadro Comparativo e `IMPORTE` exacto en Anexo Técnico (`AT-15`) |
| `GET .../{mine,leader,sufficiency}` y `/:id` | ✅ | Cambio (22-dic). `comparativeChart` y `technicalAnnex` llegan en `null`; solo `/resources` y `/review` los traen |
| `GET /api/v1/comparative-charts` y `GET /api/v1/technical-annexes` | ✅ | Corrección (22-dic). `requester.department` es el de la solicitud, no el actual del solicitante; `search` toma `%` y `_` como texto. Anexo consolidado con el orden de las bandejas |
| `PATCH /api/v1/users/:id/deactivate`, `roles/transfer`, `activities/:activityId/leader` y `components/:componentId/leader` | ✅ | Cambio (22-dic). No se desactiva a quien aún lidera; un relevo que deja a la persona sin roles desactiva su cuenta |
| `POST /api/v1/invitations` | ✅ | Validación nueva (22-dic). Un puesto de titular único con invitación pendiente cuenta como ocupado (`409`) |
| `POST /api/v1/purchase-requests`, `PUT .../mine/:id` y vistas de solicitud | ✅ | Cada producto requiere y devuelve `estimatedUnitPrice`. El Anexo Técnico usa el precio guardado. Requiere actualizar la base y el frontend. |
| `POST /api/v1/user/webhook/clerk` y `POST .../resources/:id/segment` | ✅ | Corrección (23-dic). Firma inválida del webhook responde `400` (antes `500`) y usa el correo principal; segmentar sin tipo de compra responde `409 SegmentationRequiresPurchaseTypeError` |
| `PUT .../resources/:id/raas-entry` y `db/inserts.sql` | ✅ | Validación nueva (23-dic). `validityEndDate` anterior a `validityStartDate` responde `400` (`RA-14a`). `db/inserts.sql` ya se puede volver a correr sin errores |
| `PUT`/`DELETE /api/v1/users/:id/roles/:roleCode`, `PATCH .../roles/transfer`, `activities/:activityId/leader` y `components/:componentId/leader` | ✅ | Cambio (23-dic). Además de la ficha, el `publicMetadata` de Clerk recibe `roleIds`, `activityIds` y `componentId` de cada cuenta afectada. Sin cambios de contrato |

---

## Conceptos que cambian cómo funciona el front

### El backend decide qué ve cada usuario

- El usuario **siempre** sale del token de Clerk. El front **nunca** manda `userId`, `requestedBy`, `scope` ni banderas que amplíen lo que un usuario puede ver.
- **Los roles se validan contra la base de datos**, no contra la metadata del token.
  - El front puede seguir usando la metadata para decidir qué secciones mostrar.
  - Pero si la metadata y la base de datos no coinciden, el backend responde 403. Desde el 23-dic la metadata se actualiza cuando el admin cambia roles, relevos o asignaciones (ver "Roles y asignaciones en la metadata de Clerk").
- **Una sección del front = una ruta del backend = un rol.** No se combinan. Si un usuario tiene dos roles, ve dos secciones.
- Todas las rutas de `/purchase-requests` exigen que el usuario exista en la base de datos y esté activo. Si no, responden 403.

### Respuestas de error

Los errores de negocio tienen este formato:

```json
{
  "statusCode": 422,
  "error": "ActivityWithoutLeaderError",
  "message": "La actividad 2 no tiene un líder activo asignado; no se puede incluir en la solicitud."
}
```

- Usa **`error`** para decidir qué hacer en el front: es el nombre del error, y es estable.
- `message` viene en español y está pensado para mostrarse al usuario.

Hay otros dos formatos que no vienen de los errores de negocio:

| Origen                                             | Formato                               | Ejemplo                                                             |
| -------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------- |
| Validación del body o del query (`ValidationPipe`) | `message` es un **arreglo** de textos | `{ "statusCode": 400, "message": ["..."], "error": "Bad Request" }` |
| Guards (sin rol, usuario no registrado)            | `error` es `"Forbidden"`              | `{ "statusCode": 403, "message": "...", "error": "Forbidden" }`     |

---

## ✅ Fase 0: Esquema de base de datos

`11930e7`

**Qué cambió**

- El catálogo de estados de una solicitud queda así (ver `BUSINESS_RULES.md`, sección 5):
  - Se **quitó** `RECHAZA_RECURSOS`, porque recursos materiales no rechaza.
  - Hay **7 estados nuevos**: `RECHAZA_SUFICIENCIA_FINAL`, `APRUEBA_REVISION`, `RECHAZA_REVISION`, `AUTORIZA_DIRECCION`, `RECHAZA_DIRECCION`, `APRUEBA_FISCAL` (fin exitoso) y `RECHAZA_FISCAL`.
- Una misma actividad ahora puede aparecer en varias filas, siempre que cada fila tenga una **fuente de financiamiento distinta**.
- Cada fila guarda a su líder y su decisión (`leader_status`).

**Qué hacer en el front**

- Si el front tiene una lista de estados para mostrar o filtrar, quitar `RECHAZA_RECURSOS` y agregar los nuevos.
- En el formulario de crear solicitud, permitir que la misma actividad se repita **con otra fuente de financiamiento**.
- Hay que recrear la base de datos local. Eso borra `users`: hay que volver a dar de alta a los usuarios de prueba.

## ✅ Fase 1: Roles y modelo de dominio

`cd4048d`

**Qué cambió**

- En las respuestas de `GET /api/v1/purchase-requests` y `/:id`, cada elemento de `components` trae un campo nuevo:

  ```json
  {
    "id": "…",
    "componentId": 1,
    "activityId": 1,
    "fundingSourceId": 1,
    "estimatedAmount": 500,
    "finalAmount": 0,
    "leaderStatus": "PENDIENTE"
  }
  ```

  `leaderStatus` puede valer `PENDIENTE`, `APROBADO` o `RECHAZADO`: es la decisión del líder **sobre esa fila**.

**Por qué**

- El líder aprueba fila por fila.
- Si **una** fila se rechaza, la solicitud completa pasa a `RECHAZA_LIDER`.
- Cuando **todas** las filas quedan aprobadas, pasa a `APRUEBA_LIDER`.

**Qué hacer en el front:** nada obligatorio, es un campo extra. Sirve para mostrar el avance de la aprobación por fila.

> En la fase 3 se eliminaron esas rutas y la forma de `components` cambió. Usa el contrato de la fase 3.

## ✅ Fase 2: Crear solicitud

`POST /api/v1/purchase-requests`

**Qué cambió**

- **El body ya no lleva `requestedBy`.** Si se manda, el backend responde 400, porque no acepta campos que no conoce. El solicitante es el usuario del token.
- Solo pueden crear usuarios con el rol **`solicitante`** en la base de datos. Cualquier otro usuario recibe 403.
- Cada fila de distribución queda ligada al **líder actual de su actividad**. Ese líder es el que la va a aprobar, aunque después se reasigne la actividad.

**Body**

```json
{
  "justification": "…",
  "isoIds": [1, 2],
  "requestComponents": [
    {
      "componentId": 5,
      "activityId": 12,
      "fundingSourceId": 1,
      "estimatedAmount": 500
    },
    {
      "componentId": 4,
      "activityId": 3,
      "fundingSourceId": 1,
      "estimatedAmount": 200
    }
  ],
  "productItems": [
    {
      "budgetItemId": 7,
      "measurementUnitId": 1,
      "quantity": 5,
      "description": "…",
      "estimatedUnitPrice": 140,
      "estimatedAmount": 700
    }
  ]
}
```

- `estimatedUnitPrice` es el precio unitario estimado original sin IVA. `estimatedAmount` es el **importe total de la línea, sin IVA** y debe coincidir con `quantity × estimatedUnitPrice` redondeado a cuatro decimales.
- La suma de `requestComponents[].estimatedAmount` tiene que ser igual a la suma de `productItems[].estimatedAmount`, exacta a 4 decimales (sin tolerancia desde el 20-dic).

**Respuesta:** `201 { "id": "<uuid>" }`

**Errores**

| HTTP | `error`                                                      | Cuándo                                                                         | Qué mostrar o hacer                              |
| ---- | ------------------------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------ |
| 400  | `Bad Request` (arreglo en `message`)                         | Body inválido, o trae `requestedBy`                                            | Errores de cada campo                            |
| 400  | `ComponentsAmountMismatchError`                              | La suma de las filas no coincide con la de los productos                       | Pedir que se ajuste el reparto                   |
| 400  | `DuplicatedRequestComponentError`                            | Se repite componente + actividad + fuente                                      | Avisar que esa combinación ya está               |
| 400  | `MissingRequestComponentsError` / `MissingProductItemsError` | Falta al menos una fila o un producto                                          | —                                                |
| 403  | `Forbidden`                                                  | El usuario no tiene el rol `solicitante`, o no está registrado o está inactivo | —                                                |
| 422  | `ActivityWithoutLeaderError`                                 | La actividad **no tiene un líder activo**                                      | La solicitud no se puede crear con esa actividad |
| 422  | `ActivityNotInComponentError`                                | La actividad no pertenece al componente elegido, o no existe                   | Revisar los selects de componente y actividad    |
| 422  | `ComponentReferenceNotFoundError`                            | El componente o la fuente de financiamiento no existe                          | —                                                |
| 422  | `ProductReferenceNotFoundError`                              | La partida o la unidad de medida no existe                                     | —                                                |
| 422  | `PurchaseRequestIsosNotFoundError`                           | Alguna norma ISO no existe                                                     | —                                                |

**Qué hacer en el front**

- Quitar `requestedBy` del body.
- En el selector de actividad, mostrar solo las actividades del componente elegido.
- 🔜 Lo ideal es ofrecer **solo actividades que ya tengan líder**. Para eso hace falta un endpoint de catálogo que todavía no existe (pendiente del lado del admin). Mientras tanto, mostrar el mensaje de `ActivityWithoutLeaderError`.

---

## ✅ Fase 3: Bandejas, una ruta por sección

**Qué cambió**

Se eliminaron `GET /api/v1/purchase-requests` y `GET /api/v1/purchase-requests/:id`, el query param `scope` y el campo `isRequester`. En su lugar hay una ruta por sección:

| Ruta                                        | Rol requerido              | Qué solicitudes trae                                                                                        | Qué filas de distribución trae |
| ------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `GET /api/v1/purchase-requests/mine`        | `solicitante`              | Las que creó el usuario, en cualquier estado                                                                | Todas                          |
| `GET /api/v1/purchase-requests/leader`      | `lider_actividad`          | Las que tienen al menos una fila de la que él es líder, en cualquier estado                                 | **Solo las suyas**             |
| `GET /api/v1/purchase-requests/sufficiency` | `suficiencia_presupuestal` | Desde `APRUEBA_LIDER` en adelante (no ve `SOLICITADO` ni `RECHAZA_LIDER`)                                   | Todas                          |
| `GET /api/v1/purchase-requests/resources`   | `recursos_materiales`      | Desde `AUTORIZA_SUFICIENCIA` en adelante (no ve `RECHAZA_SUFICIENCIA`, pero sí `RECHAZA_SUFICIENCIA_FINAL`) | Todas                          |

- Cada ruta tiene su detalle: `/mine/:id`, `/leader/:id`, `/sufficiency/:id` y `/resources/:id`.
- **Los productos siempre vienen completos**, también para el líder.

**Por qué**

- Cada sección del front corresponde a un rol. El backend valida ese rol en la base de datos y filtra por el usuario del token.
- Con `scope`, el cliente elegía qué ver. Ahora el cliente solo elige la sección, y entrar a una sección exige tener su rol.
- El líder solo recibe sus filas porque **un líder no puede ver cuánto se le pide a otro**.

**Query params** (todos opcionales; solo reducen lo que la sección ya permite ver)

| Param          | Rutas          | Descripción                                                              |
| -------------- | -------------- | ------------------------------------------------------------------------ |
| `page`         | todas          | Por defecto 1                                                            |
| `limit`        | todas          | Por defecto 10, máximo 100                                               |
| `status`       | todas          | Estado de la solicitud                                                   |
| `search`       | todas          | Busca por folio (`requestNumber`). Máximo 20 caracteres                  |
| `leaderStatus` | solo `/leader` | `PENDIENTE`, `APROBADO` o `RECHAZADO`: estado **de las filas del líder** |

Para la bandeja de **"pendientes por decidir"** del líder, usa `GET /leader?status=SOLICITADO&leaderStatus=PENDIENTE`. Hay que mandar los dos filtros: con `leaderStatus=PENDIENTE` solo, también salen solicitudes que otro líder ya rechazó, porque ahí su fila se queda en `PENDIENTE`.

**Respuesta de un listado**

```json
{
  "data": [/* PurchaseRequestView[] */],
  "meta": { "page": 1, "limit": 10, "total": 6, "totalPages": 1 }
}
```

**Respuesta de un detalle** (`PurchaseRequestView`; cada elemento de `data` tiene la misma forma)

```json
{
  "id": "uuid",
  "requestNumber": 2,
  "status": "APRUEBA_LIDER",
  "purchaseType": null,
  "justification": "…",
  "totalAmountEstimated": 100,
  "totalAmountFinal": 0,
  "requester": {
    "id": "uuid",
    "title": "Ing.",
    "firstName": "…",
    "lastName": "…",
    "email": "…",
    "department": { "id": 21, "name": "ARQUITECTURA" }
  },
  "isos": [{ "id": 1, "name": "ISO 9001:2015 Gestión de la Calidad" }],
  "components": [
    {
      "id": "uuid de la fila",
      "component": { "id": 1, "code": "01", "name": "…" },
      "activity": { "id": 1, "code": "01", "name": "…" },
      "administrativeUnit": {
        "id": 1,
        "code": "1000",
        "name": "Dirección Académica"
      },
      "fundingSource": { "id": 1, "code": "11", "name": "Recurso Fiscal" },
      "estimatedAmount": 100,
      "finalAmount": 0,
      "leader": {
        "id": "uuid",
        "title": "L.C.",
        "firstName": "…",
        "lastName": "…"
      },
      "leaderStatus": "APROBADO",
      "leaderDecidedAt": "2026-11-23T08:01:06.000Z"
    }
  ],
  "productItems": [
    {
      "id": "uuid",
      "budgetItem": {
        "id": 1,
        "code": "200000",
        "name": "MATERIALES Y SUMINISTROS"
      },
      "measurementUnit": { "id": 1, "name": "Bulto" },
      "quantity": 2,
      "description": "…",
      "estimatedUnitPrice": 50,
      "estimatedAmount": 100,
      "finalAmount": 0
    }
  ],
  "createdAt": "…",
  "updatedAt": "…"
}
```

Cambios respecto a la respuesta anterior:

- Se quitaron `requestedBy` (ahora es `requester.id`), `isoIds` (ahora es `isos`) e `isRequester`.
- `requester.departmentName` pasó a ser `requester.department.name`.
- En cada fila, `componentId`, `activityId` y `fundingSourceId` pasaron a ser objetos `{ id, code, name }`. Se agregaron `administrativeUnit`, `leader` y `leaderDecidedAt`.
- En cada producto, `budgetItemId` y `measurementUnitId` pasaron a ser objetos.
- Las filas vienen ordenadas por clave de componente, después de actividad y después de fuente.

**Errores**

| HTTP | `error`                        | Cuándo                                                                                                          |
| ---- | ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| 400  | `Bad Request`                  | Query param inválido, o un `:id` que no es un UUID                                                              |
| 403  | `Forbidden`                    | El usuario no tiene el rol de esa sección, o no está registrado o está inactivo                                 |
| 404  | `PurchaseRequestNotFoundError` | La solicitud no existe **o no entra en esa sección**. No se distinguen, para no revelar qué solicitudes existen |

**Qué hacer en el front**

- Cambiar cada pantalla a la ruta de su sección. Por ejemplo: "Mis solicitudes" usa `/mine`, la bandeja del líder usa `/leader` y la de suficiencia usa `/sufficiency`.
- Usar los nombres y claves que ya vienen en la respuesta. Ya no hace falta cruzar contra los catálogos.
- Para la cabecera del formato del líder (componente, actividad, unidad administrativa y presupuesto a afectar), usar sus filas en `components`.
- El área solicitante es `requester.department.name`.

## ✅ Fase 4: Decisiones de líderes y de suficiencia

### Decisión del líder sobre una fila

`POST /api/v1/purchase-requests/leader/:id/rows/:rowId/decision` (rol `lider_actividad`)

- `:id` es el id de la solicitud.
- `:rowId` es el `id` de la fila, el mismo que viene en `components[].id` de `GET /leader/:id`.

```json
{ "decision": "APROBADO" }
{ "decision": "RECHAZADO", "justification": "No hay presupuesto en mi actividad" }
```

**Reglas** (ver `BUSINESS_RULES.md`, sección 5.1)

- El líder decide **fila por fila**, y solo las filas donde él es el líder.
- Si **una** fila se rechaza, la solicitud completa pasa a `RECHAZA_LIDER`. Desde ese momento **ningún líder puede decidir**, aunque tenga filas pendientes.
- Cuando **todas** las filas están aprobadas, la solicitud pasa a `APRUEBA_LIDER` y le llega a suficiencia.
- Una fila decidida no se puede cambiar.
- Si dos líderes deciden al mismo tiempo, el backend procesa una decisión a la vez, así que el resultado siempre es consistente.

**Respuesta:** `200` con la solicitud **tal como la ve el líder después de decidir**. Es el mismo `PurchaseRequestView` de `GET /leader/:id`, con `status` y `components[].leaderStatus` ya actualizados. Sirve para refrescar la pantalla sin otra llamada.

### Decisión de suficiencia (primera revisión, con el monto estimado)

`POST /api/v1/purchase-requests/sufficiency/:id/decision` (rol `suficiencia_presupuestal`)

```json
{ "decision": "AUTORIZA" }
{ "decision": "RECHAZA", "justification": "El estimado excede el presupuesto disponible" }
```

- Solo aplica cuando la solicitud está en `APRUEBA_LIDER`.
- `AUTORIZA` → `AUTORIZA_SUFICIENCIA`. Desde ahí la solicitud aparece en la bandeja de recursos materiales.
- `RECHAZA` → `RECHAZA_SUFICIENCIA`. Es terminal.

**Respuesta:** `200` con la solicitud como la ve suficiencia (el mismo `PurchaseRequestView` de `GET /sufficiency/:id`).

### Reglas comunes

- **Todo rechazo exige `justification`.** Si llega vacía o solo con espacios, responde 400. Máximo 2000 caracteres.
- `justification` también se acepta al aprobar. Es opcional y se guarda.
- Cada decisión queda en un historial: quién, cuándo, la justificación, y el estado antes y después. Viene en el campo `history` de las respuestas (ver la sección siguiente).

### Errores

| HTTP | `error`                               | Cuándo                                                                 | Qué hacer en el front                |
| ---- | ------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------ |
| 400  | `Bad Request`                         | `decision` inválida, `justification` muy larga, o un id que no es UUID | —                                    |
| 400  | `RejectionJustificationRequiredError` | Rechazo sin justificación                                              | Pedir la justificación               |
| 403  | `Forbidden`                           | El usuario no tiene el rol                                             | —                                    |
| 404  | `PurchaseRequestNotFoundError`        | La solicitud no existe, o suficiencia todavía no la ve                 | Regresar a la bandeja                |
| 404  | `RequestComponentNotFoundError`       | La fila no existe o no es del líder                                    | Regresar a la bandeja                |
| 409  | `LeaderRowAlreadyDecidedError`        | Esa fila ya se había decidido                                          | Refrescar el detalle                 |
| 409  | `RequestNotAwaitingLeadersError`      | Otro líder ya rechazó, o la solicitud ya pasó de etapa                 | Refrescar y mostrar el estado actual |
| 409  | `InvalidStatusTransitionError`        | Suficiencia ya decidió, o la solicitud no está en `APRUEBA_LIDER`      | Refrescar y mostrar el estado actual |

Los **409** significan "esto ya cambió mientras lo veías". Lo correcto es refrescar el detalle y mostrar el estado nuevo, no mostrar un error genérico.

### Qué hacer en el front

- **Bandeja del líder:**
  - Usar `GET /leader?status=SOLICITADO&leaderStatus=PENDIENTE` para listar lo que le falta decidir.
  - En el detalle, mostrar los botones de aprobar y rechazar **por fila**, solo si `status === 'SOLICITADO'` y `leaderStatus === 'PENDIENTE'`.
- **Bandeja de suficiencia:**
  - Usar `GET /sufficiency?status=APRUEBA_LIDER` para listar lo que le falta decidir.
  - Mostrar los botones de autorizar y rechazar solo si `status === 'APRUEBA_LIDER'`.
- Al rechazar, pedir la justificación antes de enviar. Es obligatoria.

## ✅ Historial de decisiones (`history`)

**Qué cambió**

`PurchaseRequestView` trae un campo nuevo, `history`. Viene en **todas las bandejas**, en los listados y en el detalle. Es la lista de decisiones, de la más antigua a la más reciente:

```json
"history": [
  {
    "id": "uuid",
    "decision": "APROBADO",
    "statusBefore": "SOLICITADO",
    "statusAfter": null,
    "justification": null,
    "user": { "id": "uuid", "title": "L.C.", "firstName": "Ana", "lastName": "…" },
    "signerName": null,
    "requestComponentId": "uuid de la fila",
    "activity": { "id": 1, "code": "01", "name": "…" },
    "createdAt": "2026-11-23T08:14:43.122Z"
  },
  {
    "id": "uuid",
    "decision": "RECHAZADO",
    "statusBefore": "SOLICITADO",
    "statusAfter": "RECHAZA_LIDER",
    "justification": "Sin presupuesto en la actividad",
    "user": { "id": "uuid", "title": null, "firstName": "Beto", "lastName": "…" },
    "signerName": null,
    "requestComponentId": "uuid de la fila",
    "activity": { "id": 9, "code": "01", "name": "…" },
    "createdAt": "2026-11-23T08:14:43.154Z"
  }
]
```

| Campo                             | Significado                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `decision`                        | `APROBADO` o `RECHAZADO`. Para suficiencia, `AUTORIZA` se guarda como `APROBADO` y `RECHAZA` como `RECHAZADO`                                                 |
| `statusBefore` / `statusAfter`    | Estado de la solicitud antes y después. `statusAfter: null` significa que la decisión **no cambió el estado**: por ejemplo, un líder aprobó pero faltan otros |
| `justification`                   | Obligatoria en los rechazos y opcional en las aprobaciones                                                                                                    |
| `user`                            | Quién registró la decisión en el sistema                                                                                                                      |
| `requestComponentId` / `activity` | Solo en decisiones de líder: qué fila y qué actividad. En las demás vienen en `null`                                                                          |
| `signerName`                      | 🔜 Para las firmas físicas (Director General, Recursos Financieros). Por ahora siempre `null`                                                                 |

**Por qué**

Cuando una solicitud se rechaza, todos los involucrados tienen que saber **quién la rechazó y por qué**. Esto incluye al solicitante, que no puede reenviarla.

**Privacidad del líder:** el líder ve las decisiones de los otros líderes (nombre, actividad y justificación), pero **no sus importes**. El historial no incluye importes.

**Qué hacer en el front**

- En el detalle de cualquier bandeja, mostrar el historial como una línea de tiempo.
- Si la solicitud está rechazada (`RECHAZA_*`), destacar arriba la justificación del último registro: es el motivo del rechazo.
- Para la bandeja del líder, `requestComponentId` puede ser de una fila que **no** viene en su `components`, porque es de otro líder. Para mostrar el contexto, usar `activity`.

## ✅ Orden de los productos

- `productItems` ahora sale **siempre en el orden en que el solicitante lo capturó**, en todas las respuestas.
- El orden se toma del arreglo `productItems` del `POST`.
- Antes el orden no estaba garantizado, y eso importa porque el formato se imprime y se firma.

**Qué hacer en el front:** mandar `productItems` en el orden en que el usuario los ve, y no reordenarlos al mostrarlos.

## ✅ Fase 5: Arreglos en el alta de usuarios (sin cambios para el front)

Son dos bugs de `user.mariadb.repository.ts`. Ninguno cambia contratos, pero conviene saberlo si algo se veía raro al dar de alta usuarios:

1. **Volver a sincronizar a un líder que ya existía fallaba.**
   - Al procesarlo otra vez, se volvían a insertar las actividades que ya tenía y chocaban con la base de datos.
   - Ahora solo se insertan las actividades nuevas.
2. **Los errores de base de datos no se traducían.**
   - Un usuario duplicado, un departamento inexistente o un componente inexistente respondían **500 genérico** en lugar de su error específico.
   - En el webhook de Clerk eso hacía que un evento repetido respondiera 500, y Clerk lo reintentaba. Ahora responde 200, que es lo esperado: el evento se procesa una sola vez.

## ✅ Invitaciones: no se puede invitar con el rol `super_admin`

`POST /api/v1/invitations`

- **Qué cambió:** si `roleIds` incluye el rol `super_admin`, el backend responde **400 `InvitationRoleNotAllowedError`**.
- **Por qué:** el super admin no se crea desde la app. Antes se podía invitar a alguien con ese rol.
- **Qué hacer en el front:** no ofrecer ese rol en el formulario de invitación. Ya está hecho en `feat/purchase-requests-bandejas`.

## ✅ Etapas (pestañas) y conteos en las bandejas

**Qué cambió**

1. Todas las bandejas (`/mine`, `/leader`, `/sufficiency` y `/resources`) aceptan un query param nuevo, **`statusGroup`**, con los valores `por_validar`, `en_proceso`, `aprobadas` o `rechazadas`. Se puede combinar con los demás filtros.
2. Ruta nueva por bandeja: **`GET /api/v1/purchase-requests/{inbox}/summary`**. Pide el mismo rol que su bandeja y regresa el total y cuántas hay en cada etapa:

```json
{
  "total": 6,
  "byGroup": {
    "por_validar": 1,
    "en_proceso": 2,
    "aprobadas": 1,
    "rechazadas": 2
  }
}
```

**Qué incluye cada etapa:** depende de la bandeja. `por_validar` es **lo que le toca a quien consulta**. La tabla completa está en `BUSINESS_RULES.md`, sección 6. En resumen:

| Bandeja        | `por_validar`                                        |
| -------------- | ---------------------------------------------------- |
| `/mine`        | Ningún líder ha decidido                             |
| `/leader`      | Le queda una fila suya pendiente                     |
| `/sufficiency` | `APRUEBA_LIDER` o `PENDIENTE_APROBACION_SUFICIENCIA` |
| `/resources`   | `AUTORIZA_SUFICIENCIA` o `EN_REVISION_RECURSOS`      |

`aprobadas` (`APRUEBA_FISCAL`) y `rechazadas` (`RECHAZA_*`) son iguales en todas.

**Por qué:** la tabla está paginada en el servidor y `status` acepta un solo estado. "En proceso" son varios estados, y filtrar en el front solo vería la página actual. Además, qué cuenta como "en proceso" es una regla de negocio y va a cambiar con nuevas etapas, así que el backend la define y el front no reparte estados.

3. Cada solicitud de las respuestas (listado y detalle) trae **`statusGroup`**, su etapa **según la bandeja que consulta**. La misma solicitud puede ser `por_validar` para suficiencia y `en_proceso` para el solicitante.

**Qué hacer en el front:** usar pestañas (Todas, Por validar, En proceso, Aprobadas y Rechazadas). En las bandejas de las áreas, la primera pestaña conviene llamarla "Por decidir". Para el color de cada solicitud, usar `statusGroup`; no hay que deducirlo del `status`. Cada pestaña manda su `statusGroup` y muestra su conteo con `/summary`. Hay que volver a pedir el resumen después de crear una solicitud o de decidir.

**Errores:** si `statusGroup` trae un valor que no existe, responde 400.

## ✅ Catálogos: solo componentes y actividades con líder (`withLeader`)

**Qué cambió**

Query param opcional **`withLeader=true`**:

| Ruta                                            | Con `withLeader=true`                                            |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| `GET /api/v1/components`                        | Solo componentes con al menos una actividad con **líder activo** |
| `GET /api/v1/activities`                        | Solo actividades con líder activo                                |
| `GET /api/v1/activities/component/:componentId` | Solo actividades de ese componente con líder activo              |

- Sin el parámetro, o con `withLeader=false`, responden igual que antes. El admin las sigue usando así.
- **No exponen quién es el líder.**
- Es la misma condición que valida el backend al crear la solicitud, así que lo que se ofrece siempre se puede enviar.

**Por qué:** el solicitante no debe ver actividades sin líder, porque esas no se pueden usar (el backend responde 422 `ActivityWithoutLeaderError`).

**Qué hacer en el front:** en "Nueva solicitud", pedir los componentes y las actividades con `?withLeader=true`. Si ningún componente tiene actividades con líder, mostrar un aviso en lugar de un formulario vacío.

---

## ✅ Fase 6: Recursos Materiales, Segmentación, Cuadro Comparativo y Envío a 2ª Validación

**Rama:** `feat/comparative_chart`

### Cambios en `PurchaseRequestView` (todas las bandejas)

Cada solicitud ahora incluye:

- `folio`: cadena (`"565"` o `"565-1"`).
- `parentRequestId`: `string | null` (UUID de la solicitud raíz si es subfolio).
- `segmentNumber`: `number` (`0` para original, `1, 2...` para subfolios).
- `awardedProvider`: `{ id, rfc, name } | null` (cuando ya se capturó mostrador o se envió con cuadro comparativo).
- `finalSubtotal`, `finalIva`, `finalRetentionIva`, `finalRetentionIsr`: desglose fiscal final (`number`).
- `comparativeChart`: `{ id, highestScore, totalAmount, awardedProviderName, updatedAt } | null` (resumen del cuadro guardado si existe).

### Filtros nuevos en `GET /api/v1/purchase-requests/resources`

- `unclassified=true`: solo solicitudes en `AUTORIZA_SUFICIENCIA` con `purchase_type IS NULL` (para el Panel principal de Recursos Materiales).
- `purchaseTypes=COMPRA_LICITACION,COMPRA_INVITACION`: filtra por una o más modalidades de compra.
- `excludeRejected=true`: excluye las solicitudes en cualquier estado rechazado (`RECHAZA_*`), usado en las bandejas por modalidad de compra para conservar el seguimiento tras enviarse a segunda suficiencia.
- `search` ahora busca tanto por `folio` (`565-1`) como por `request_number`.

### Nuevos endpoints exclusivos de `recursos_materiales`

| Método y ruta                                                      | Propósito                                 | Notas                                                                                                                                                                                                                |
| ------------------------------------------------------------------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/providers?active=true&search=...`                     | Catálogo de proveedores activos           | Ordenados alfabéticamente por nombre; busca por nombre o RFC                                                                                                                                                         |
| `PATCH /api/v1/purchase-requests/resources/:id/purchase-type`      | Asignar o cambiar modalidad               | Body `{ purchaseType }`. Pasa `AUTORIZA_SUFICIENCIA` → `EN_REVISION_RECURSOS`. Bloqueado (`409 ComparativeChartLocksRequestError`) si ya tiene cuadro comparativo                                                    |
| `POST /api/v1/purchase-requests/resources/:id/segment`             | Segmentar renglones en subfolio           | Body `{ productItemIds }`. Crea subfolio en `AUTORIZA_SUFICIENCIA` con `purchase_type = NULL` y copia todas las actividades conservando su `estimatedAmount` original. Bloqueado si tiene cuadro comparativo (`409`) |
| `PATCH /api/v1/purchase-requests/resources/:id/counter-purchase`   | Capturar proveedor e importe en mostrador | **Eliminado el 18-dic** (ver "Compra de mostrador con registro final"). Body `{ awardedProviderId, totalAmountFinal }`. Solo en `EN_REVISION_RECURSOS` con `COMPRA_MOSTRADOR`                                                                                                                |
| `POST /api/v1/purchase-requests/resources/:id/send-to-sufficiency` | Enviar a 2ª validación de Suficiencia     | Body `{ componentFinalAmounts? }`. Pasa a `PENDIENTE_APROBACION_SUFICIENCIA`, fija `product_items.final_amount`, `awarded_provider_id`, desglose fiscal y `total_amount_final`                                       |
| `GET /api/v1/comparative-charts`                                   | Bandeja de cuadros comparativos           | Filtros `status`, `statusGroup`, `search`, `page`, `limit`. Regresa `data`, `meta` y `summary`                                                                                                                       |
| `GET /api/v1/comparative-charts/:id`                               | Detalle completo de cuadro comparativo    | Incluye `request` (`PurchaseRequestView`) y `columns` (de 1 a 3 proveedores con cotizaciones y evaluaciones)                                                                                                         |
| `POST /api/v1/comparative-charts`                                  | Guardar cuadro comparativo completo       | Sin borradores parciales (`CC-04`). Mantiene la solicitud en `EN_REVISION_RECURSOS` (`CC-06`)                                                                                                                        |
| `PUT /api/v1/comparative-charts/:id`                               | Actualizar cuadro comparativo             | Solo permitido en `EN_REVISION_RECURSOS` (`CC-05`). En otro estado responde `409 ComparativeChartReadOnlyError`                                                                                                      |
| `DELETE /api/v1/comparative-charts/:id`                            | Eliminar cuadro comparativo               | Solo permitido en `EN_REVISION_RECURSOS` (`CC-05`). Desbloquea segmentación y cambio de modalidad (`CC-32`)                                                                                                          |

---

## ✅ Fase 7: Anexo Técnico y envío a 2ª Validación en Invitación/Licitación

### Cambios en `PurchaseRequestView` y bloqueos existentes

- **Campo nuevo en `PurchaseRequestView`:**
  - `technicalAnnex`: `{ id: string, updatedAt: Date } | null` (resumen del anexo técnico guardado si existe).
- **Bloqueos (`409 Conflict`):**
  - `PATCH /api/v1/purchase-requests/resources/:id/purchase-type` y `POST /api/v1/purchase-requests/resources/:id/segment` ahora también responden **`409 TechnicalAnnexLocksRequestError`** mientras la solicitud tenga un anexo técnico guardado en `EN_REVISION_RECURSOS` (`AT-08`).

### Regla actualizada de `POST /api/v1/purchase-requests/resources/:id/send-to-sufficiency`

> **Reemplazado el 15-dic para Invitación y Licitación:** esas modalidades ya no usan `send-to-sufficiency`. Ver "Registro final en Invitación y Licitación" al final de este documento. El 18-dic Mostrador también dejó de usarlo (ver "Compra de mostrador con registro final").

La obligatoriedad antes de pasar a `PENDIENTE_APROBACION_SUFICIENCIA` queda por modalidad:

| Modalidad                                 | Documento obligatorio                           | Cómo se obtienen proveedor y montos finales                                                                                                                                                           |
| ----------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COMPRA_MOSTRADOR`                        | Captura previa de mostrador                     | Proveedor e importe final ya guardados (`CounterPurchaseIncompleteError` si falta)                                                                                                                    |
| `COMPRA_ADJ_DIRECTA`                      | **Cuadro Comparativo** (Anexo Técnico opcional) | Del Cuadro Comparativo (`ComparativeChartRequiredError` si falta)                                                                                                                                     |
| `COMPRA_INVITACION` / `COMPRA_LICITACION` | **Anexo Técnico** (Cuadro Comparativo opcional) | Si tiene Cuadro Comparativo, se toman de ahí (`CC-26`, `CC-27`). Si **no** tiene Cuadro Comparativo, el body debe enviar `awardedProviderId`, `finalSubtotal` (`> 0`) y `finalIva` (`>= 0`) (`AT-06`) |

- **Body actualizado (todos opcionales según modalidad):**
  ```json
  {
    "awardedProviderId": 12,
    "finalSubtotal": 10101.9,
    "finalIva": 1616.3,
    "componentFinalAmounts": [
      { "requestComponentId": "uuid", "finalAmount": 11718.2 }
    ]
  }
  ```
- **Comportamiento cuando Invitación/Licitación envía sin Cuadro Comparativo (`AT-06`):**
  - `finalRetentionIva` = `0`, `finalRetentionIsr` = `0`, `product_items[].finalAmount` = `0`, y `totalAmountFinal = round(finalSubtotal + finalIva, 2)`.
  - Los `unitPrice` y `amount` capturados dentro del Anexo Técnico nunca sobrescriben los montos finales de la solicitud (`AT-11`).
- **Nuevos errores posibles en `send-to-sufficiency`:**
  - `409 TechnicalAnnexRequiredError`: falta guardar el Anexo Técnico en `COMPRA_INVITACION` o `COMPRA_LICITACION`.
  - `409 TechnicalAnnexAwardIncompleteError`: falta `awardedProviderId`, `finalSubtotal` (`> 0`) o `finalIva` (`>= 0`) al enviar sin Cuadro Comparativo.
  - `422 ProviderNotFoundOrInactiveError`: el `awardedProviderId` no existe o está inactivo.

### Nuevos endpoints de Anexo Técnico (`/api/v1/technical-annexes`)

> **Nota histórica (actualizado el 15-dic, 21-dic y 22-dic):** `POST` y `PUT` ya no reciben `items`, permiten múltiples distribuciones (`itemAssignments[]`), solo aplican a `COMPRA_INVITACION` y `COMPRA_LICITACION` y usan 4 decimales. Ver las secciones más recientes al final de este documento.

Exclusivos para usuarios activos con rol `recursos_materiales` (`403` para cualquier otro rol):

| Método y ruta                          | Propósito                                          | Notas                                                                                                                                                                                                                                                                                 |
| -------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/technical-annexes`        | Bandeja `"Anexo técnico"`                          | Query `status`, `statusGroup`, `search`, `page`, `limit`. Regresa `{ data, meta, summary }`. Cada resumen incluye `educationalProgram`, `projectCode`, `projectName`, `resourceScheduleMonth`, `resourceScheduleMonthLabel` (`"ago-26"`), `itemsCount`, `requester` y datos del folio |
| `GET /api/v1/technical-annexes/:id`    | Detalle completo y datos para vista previa `.xlsx` | Incluye `request` (`PurchaseRequestView`), `items` ordenados por `position` y `previewRows` (arreglo de 15 columnas por partida listas para la vista previa/exportación Excel, sin `Subtotal`, `IVA`, `Total` ni firmas)                                                              |
| `POST /api/v1/technical-annexes`       | Guardar anexo técnico completo                     | Solo en `EN_REVISION_RECURSOS` con modalidad en `{COMPRA_ADJ_DIRECTA, COMPRA_INVITACION, COMPRA_LICITACION}` y **1 sola fila** en `components` (sin `VARIOS`). Mantiene el estado en `EN_REVISION_RECURSOS` (`AT-04`)                                                                 |
| `PUT /api/v1/technical-annexes/:id`    | Actualizar anexo técnico completo                  | Solo permitido en `EN_REVISION_RECURSOS` (`AT-03`). En otro estado responde `409 TechnicalAnnexReadOnlyError`                                                                                                                                                                         |
| `DELETE /api/v1/technical-annexes/:id` | Eliminar anexo técnico                             | Solo permitido en `EN_REVISION_RECURSOS` (`AT-03`). Desbloquea segmentación y cambio de modalidad (`AT-08`)                                                                                                                                                                           |

- **Body para `POST` (y `PUT` sin `purchaseRequestId`):**
  ```json
  {
    "purchaseRequestId": "uuid",
    "educationalProgram": "Ing. en Sistemas Computacionales",
    "projectCode": null,
    "projectName": "Diseño e implementación de un tensiómetro digital",
    "resourceScheduleMonth": "2026-08",
    "items": [
      {
        "productItemId": "uuid",
        "technicalSpecifications": "Descripción técnica (1 a 5000 caracteres)",
        "unitPrice": 80.78
      }
    ]
  }
  ```
- **Errores de `/api/v1/technical-annexes`:**
  - `400 TechnicalAnnexValidationError` (o `Bad Request` de DTO): especificaciones vacías o `> 5000` caracteres, `unitPrice < 0` o más de 2 decimales, `resourceScheduleMonth` distinto a `YYYY-MM`, artículos faltantes/repetidos/ajenos.
  - `404 TechnicalAnnexNotFoundError`: no existe el `id` solicitado.
  - `409 TechnicalAnnexAlreadyExistsError`: la solicitud ya tiene un anexo técnico guardado.
  - `409 TechnicalAnnexReadOnlyError`: la solicitud ya avanzó más allá de `EN_REVISION_RECURSOS`.
  - `409 TechnicalAnnexMultipleComponentsError`: la solicitud tiene más de 1 fila de distribución presupuestal (no se permite `VARIOS`, `AT-09`).
  - `409 TechnicalAnnexRequestInvalidError`: la solicitud no existe, no ha llegado a Recursos Materiales o su modalidad no admite anexo técnico.

**Qué hacer en el front (`sigmas`):**

- Agregar la bandeja `"Anexo técnico"` consumiendo `GET /api/v1/technical-annexes`.
- Construir la captura/edición/vista previa `.xlsx` (15 columnas usando `previewRows`, sin totales ni firmas) consumiendo `GET /:id`, `POST`, `PUT /:id` y `DELETE /:id`; precargar `educationalProgram` con `request.requester.department.name` y cada `technicalSpecifications` con `productItems[].description`.
- En el modal/botón de enviar a 2ª revisión de Suficiencia: para `COMPRA_INVITACION` y `COMPRA_LICITACION`, validar `request.technicalAnnex !== null`; si `request.comparativeChart === null`, solicitar `awardedProviderId`, `finalSubtotal` (`> 0`) y `finalIva` (`>= 0`, mostrando el cálculo `finalSubtotal + finalIva`).

---

## ✅ Fase 8: Segunda validación de Suficiencia Presupuestal (montos finales)

### Nuevo endpoint exclusivo de `suficiencia_presupuestal`

- **`POST /api/v1/purchase-requests/sufficiency/:id/final-decision`** (`200 OK`, regresa el `PurchaseRequestView` actualizado).
- Solo accesible para usuarios activos con el rol `suficiencia_presupuestal` en la base de datos (`403 Forbidden` para cualquier otro rol).
- Aplica únicamente cuando la solicitud está en `PENDIENTE_APROBACION_SUFICIENCIA` y de forma independiente para folios originales y subfolios derivados (`segmentNumber > 0`), en cualquiera de las 4 modalidades (`COMPRA_MOSTRADOR`, `COMPRA_ADJ_DIRECTA`, `COMPRA_INVITACION`, `COMPRA_LICITACION`).

**Body**

```json
{
  "decision": "APRUEBA",
  "justification": "Opcional al aprobar; obligatoria al rechazar (máx. 2000 caracteres)"
}
```

- `decision`: `"APRUEBA"` (pasa a `APRUEBA_SUFICIENCIA`) o `"RECHAZA"` (pasa a `RECHAZA_SUFICIENCIA_FINAL`, estado terminal).
- `justification`: opcional al aprobar (se guarda en el historial si se envía); **obligatoria** y no vacía al rechazar (`SF-09`).

**Reglas clave para el front**

- **Sin bloqueo ni regreso a líderes por excedente (`SF-10`):** si `totalAmountFinal > totalAmountEstimated`, el backend permite tanto aprobar como rechazar. El front debe mostrar claramente la diferencia y una alerta visual si excede el estimado, dejando la decisión a criterio de Suficiencia.
- **Sin generación de archivos al aprobar (`SF-07`):** aprobar solo transiciona a `APRUEBA_SUFICIENCIA` y registra en historial; no genera documentos oficiales ni Orden de compra.
- **Exclusividad de documentos del estudio (`SF-18`):** Cuadro Comparativo (`CC-03`) y Anexo Técnico (`AT-02`) siguen restringidos a `recursos_materiales` (`403` para Suficiencia).

**Errores posibles**

- `400 Bad Request` (`ValidationPipe`): `decision` inválido o `justification` excede 2000 caracteres.
- `400 RejectionJustificationRequiredError`: se intentó rechazar sin justificación o solo con espacios.
- `403 Forbidden`: usuario inactivo o sin rol `suficiencia_presupuestal`.
- `404 PurchaseRequestNotFoundError`: la solicitud no existe o aún no es visible para Suficiencia.
- `409 InvalidStatusTransitionError`: la solicitud ya no está en `PENDIENTE_APROBACION_SUFICIENCIA`.
- `409 FinalSufficiencyDataIncompleteError`: la solicitud carece de proveedor adjudicado (`awardedProvider === null`) o tiene `totalAmountFinal <= 0`.

### Cambio en etapas (`statusGroup` y `/summary`)

- En las bandejas **`sufficiency`** y **`resources`** (incluyendo `/comparative-charts` y `/technical-annexes`):
  - `aprobadas` ahora incluye `APRUEBA_SUFICIENCIA`, `APRUEBA_REVISION`, `AUTORIZA_DIRECCION` y `APRUEBA_FISCAL` (`SF-13`).
  - `en_proceso` queda con `AUTORIZA_SUFICIENCIA` y `EN_REVISION_RECURSOS` en `sufficiency`, y con `PENDIENTE_APROBACION_SUFICIENCIA` en `resources`.
- En **`mine`** (Solicitante) y **`leader`** (Líder de actividad) no hay cambios: `APRUEBA_SUFICIENCIA`, `APRUEBA_REVISION` y `AUTORIZA_DIRECCION` siguen en `en_proceso` hasta `APRUEBA_FISCAL` (`SF-14`).
- En todas las bandejas, cualquier `RECHAZA_*` (incluido un rechazo posterior tras `APRUEBA_SUFICIENCIA`) pasa a `rechazadas` (`SF-15`, `SF-16`).

**Qué hacer en el front (`sigmas`):**

- Agregar `decideFinalAsSufficiency(id, payload)` en `purchaseRequestsService.js` apuntando a `POST /api/v1/purchase-requests/sufficiency/:id/final-decision`.
- Mostrar la tarjeta de segunda validación en `PurchaseRequestDetail` para la bandeja `sufficiency` cuando el estado sea `PENDIENTE_APROBACION_SUFICIENCIA`, `APRUEBA_SUFICIENCIA` o `RECHAZA_SUFICIENCIA_FINAL` (`SF-17`), incluyendo solicitante, área, modalidad, proveedor adjudicado, estimado vs final, diferencia con alerta visual si `totalAmountFinal > totalAmountEstimated`, desglose fiscal (subtotal, IVA y retenciones si existen) y comparativo estimado vs final por actividad.

---

## ✅ Configuración: `ORIGINS` vuelve a controlar Clerk (sin cambios de contrato)

**Qué cambió:** el guard de Clerk toma `authorizedParties` de `ORIGINS`, y la URL de las invitaciones es el primer origen de `ORIGINS` + `/user-register`. Se quitó `CLERK_INVITATION_REDIRECT_URL`.

**Por qué:** así estaba en `main` (despliegue). El revert `4ff125a` lo regresó en `dev` a `localhost` fijo.

**Qué hacer en el front (`sigmas`):** quitar `CLERK_INVITATION_REDIRECT_URL` del `README.md` y aclarar que el primer origen de `ORIGINS` debe ser la URL del front.

---

## ✅ Invitaciones: reintentar el envío y cancelar sin dejar nada en Clerk

**Qué cambió**

- **Nuevo `POST /api/v1/invitations/:id/retry`** (solo super admin, `204`). Aplica a invitaciones con `clerkInvitationId: null`, es decir, cuyo envío a Clerk falló o no se confirmó. Si Clerk ya tiene una invitación pendiente para ese correo, se reutiliza sin mandar otro correo; si no, se crea.
- **`DELETE /api/v1/invitations/:id`**: si la invitación no tiene `clerkInvitationId`, busca en Clerk la pendiente de ese correo y la revoca antes de borrarla.
- **`POST /api/v1/invitations`**: si Clerk ya tiene una pendiente para el correo, la reutiliza en lugar de fallar.

**Errores nuevos en `retry`**

- `404 InvitationNotFoundError`: no existe.
- `409 InvitationAlreadySentError`: ya tiene `clerkInvitationId`.
- `502 ClerkInvitationError`: Clerk volvió a fallar; la invitación sigue sin confirmar y se puede reintentar.

**Por qué:** si Clerk fallaba después de guardar la invitación, esta reservaba el componente y las actividades, bloqueaba el correo, y al cancelarla podía quedar viva en Clerk.

**Qué hacer en el front:** en la tabla de invitaciones, marcar en rojo las que tengan `clerkInvitationId: null` ("Envío sin confirmar") y agregar el botón **Reintentar**, que llama a `POST /invitations/:id/retry`.

---

## ✅ Usuarios: tres errores que respondían 500 ahora tienen su código

`POST /api/v1/user/webhook/clerk`, `POST /api/v1/users/me/sync` y los demás endpoints de `/api/v1/users` (todos usan `UserExceptionFilter`).

**Qué cambió**

- `409 ComponentAlreadyHasLeaderError`: al dar de alta al usuario, el componente de su invitación ya tiene otro líder. Igual que `ActivityAlreadyHasLeaderError` con las actividades.
- `422 InvalidUserComponentRoleError`: el rol y el componente no coinciden (hay rol de líder de componente sin componente, o al revés).
- `400 InvalidUserFieldError`: algún campo del usuario no es válido.

La respuesta tiene la forma de siempre: `{ "statusCode", "error", "message" }`.

**Por qué:** se lanzaban, pero el filtro no los atrapaba, así que Nest respondía `500` genérico. En el webhook, Clerk reintentaba el evento sin que el problema se pudiera resolver.

**Qué hacer en el front:** nada obligatorio. Si al iniciar sesión `users/me/sync` responde `409` o `422`, se puede mostrar el `message` en lugar de un error genérico.

## ✅ Productos: la descripción y las especificaciones admiten hasta 5000 caracteres

`POST /api/v1/purchase-requests` (`productItems[].description`) y `POST`/`PUT /api/v1/technical-annexes` (`items[].technicalSpecifications`).

**Qué cambió:** el límite pasó de `500` a `5000` caracteres en los dos campos. Las columnas `product_items.description` y `technical_annex_items.technical_specifications` ahora son `VARCHAR(5000)`. Los errores son los mismos: `400` si el texto está vacío o pasa el límite.

**Por qué:** las especificaciones de algunos productos no cabían en 500 caracteres. Las del Anexo Técnico se precargan con la descripción, así que comparten el mismo límite.

**Qué hacer en el front:** usar `5000` como límite de la descripción en Nueva solicitud y de las especificaciones en el Anexo Técnico.

**Base de datos:** se editó la migración `20261027165413_schemas.sql`. Hay que recrear la base local.

## ✅ Fase 9: Devolución y edición de rechazos, rechazo de Recursos Materiales, Proveedores y cierre en Servicios Administrativos

### Cambios en esquema de base de datos (entorno de desarrollo)

- Se actualiza directamente el único archivo [`db/migrations/20261027165413_schemas.sql`](../db/migrations/20261027165413_schemas.sql) (sin crear migraciones nuevas; en desarrollo se vuelve a levantar la BD desde cero):
  - En los `ENUM` de `purchase_requests.status`, `purchase_request_history.status_before` y `purchase_request_history.status_after`:
    - Se agrega `'RECHAZA_RECURSOS'` y `'FINALIZADA'`.
    - Se eliminan los 6 estados sin uso posteriores a `APRUEBA_SUFICIENCIA`: `'APRUEBA_REVISION'`, `'RECHAZA_REVISION'`, `'AUTORIZA_DIRECCION'`, `'RECHAZA_DIRECCION'`, `'APRUEBA_FISCAL'` y `'RECHAZA_FISCAL'`.
  - Se agrega `'REENVIADO'` al `ENUM` de `purchase_request_history.decision` (`'APROBADO'`, `'RECHAZADO'`, `'REENVIADO'`).
  - `purchase_request_history.request_component_id` cambia de `ON DELETE CASCADE` a `ON DELETE SET NULL` para conservar los rechazos previos de líderes cuando el solicitante edita las filas de distribución.
  - La tabla `providers` **no** sufre cambios de columnas ni estructura.

### 1. Rechazo por Recursos Materiales (`POST /api/v1/purchase-requests/resources/:id/reject`)

- Exclusivo para usuarios activos con rol `recursos_materiales` (`403 Forbidden` para otros roles).
- Válido únicamente **antes de enviar a segunda revisión de Suficiencia**: cuando la solicitud está en `AUTORIZA_SUFICIENCIA` o `EN_REVISION_RECURSOS`.
- Regresa el `PurchaseRequestView` actualizado con `status: "RECHAZA_RECURSOS"`.

**Body**

```json
{
  "justification": "Motivo obligatorio del rechazo (1 a 2000 caracteres)"
}
```

**Comportamiento al confirmar:**

- Cambia el estatus a `RECHAZA_RECURSOS` dentro de una transacción con bloqueo de fila.
- Si existe un Cuadro Comparativo y/o Anexo Técnico guardado para esa solicitud, los **elimina al momento** junto con `purchase_type = NULL`, `awarded_provider_id = NULL`, montos finales en `0.00` (`finalSubtotal`, `finalIva`, `finalRetentionIva`, `finalRetentionIsr`, `totalAmountFinal` y `finalAmount` en filas y productos).
- Inserta el registro en `purchase_request_history` (`decision: "RECHAZADO"`, `justification` obligatoria).
- Si la solicitud estaba segmentada (`565`, `565-1`), afecta únicamente al folio o subfolio rechazado; los demás continúan su ciclo de vida independiente.

**Errores posibles:**

- `400 Bad Request` / `400 RejectionJustificationRequiredError`: justificación vacía o excede 2000 caracteres.
- `403 Forbidden`: usuario inactivo o sin rol `recursos_materiales`.
- `404 PurchaseRequestNotFoundError`: la solicitud no existe o aún no es visible para Recursos Materiales.
- `409 InvalidStatusTransitionError`: la solicitud ya se envió a `PENDIENTE_APROBACION_SUFICIENCIA`, fue aprobada en 2ª Suficiencia (`APRUEBA_SUFICIENCIA`) o está en otro estado no válido.

### 2. Actualización en 2ª validación de Suficiencia (`POST /api/v1/purchase-requests/sufficiency/:id/final-decision`)

- Cuando Suficiencia rechaza (`decision: "RECHAZA"`), `RECHAZA_SUFICIENCIA_FINAL` deja de ser terminal:
  - Elimina al momento el Cuadro Comparativo y/o Anexo Técnico guardados para ese folio y limpia `purchase_type`, `awarded_provider_id` y montos finales a `0.00`.
  - Devuelve la solicitud al solicitante para que vea la justificación, la edite y la reenvíe.
- Una vez que Suficiencia aprueba (`APRUEBA_SUFICIENCIA`), la solicitud queda bloqueada para ediciones o devoluciones hacia atrás.

### 3. Edición y reenvío por el solicitante (`PUT /api/v1/purchase-requests/mine/:id`)

- Exclusivo para usuarios activos con rol `solicitante` y dueños de la solicitud (`requestedBy === viewer.userId`; de lo contrario responde `404 PurchaseRequestNotFoundError`).
- Permitido únicamente cuando la solicitud está en uno de los 4 rechazos previos a `APRUEBA_SUFICIENCIA`:
  - `RECHAZA_LIDER`
  - `RECHAZA_SUFICIENCIA`
  - `RECHAZA_RECURSOS`
  - `RECHAZA_SUFICIENCIA_FINAL`
- **Body:** exactamente el mismo contrato que `POST /api/v1/purchase-requests` (`justification`, `isoIds`, `requestComponents`, `productItems`).
- **Respuesta (`200 OK`):** regresa el `PurchaseRequestView` actualizado en estado `SOLICITADO`.

**Reglas y validaciones:**

- Aplica exactamente las mismas validaciones de creación (al menos 1 norma ISO, al menos 1 fila de distribución, al menos 1 producto, actividad perteneciente al componente y con líder activo actual, sin combinaciones duplicadas y suma de importes de `requestComponents` igual a suma de `productItems` cuadre exacto a 4 decimales).
- En folios o subfolios segmentados (`565`, `565-1`), la edición aplica de forma independiente a ese folio y la suma de actividades debe cuadrar con los productos propios de ese folio/subfolio.
- Reemplaza ISOs, `request_components` (todas reiniciadas a `leaderStatus: "PENDIENTE"`, `leaderDecidedAt: null`, `finalAmount: 0` y asignadas al líder activo actual de cada actividad) y `product_items` (con `finalAmount: 0`).
- Conserva intacto el historial previo (`ON DELETE SET NULL` en `request_component_id`) y agrega un nuevo evento en `history` con `decision: "REENVIADO"`, `statusBefore: <RECHAZA_*>`, `statusAfter: "SOLICITADO"`, `justification: null` y el usuario solicitante.
- Al volver a `SOLICITADO`, la solicitud sale de la pestaña `Rechazadas` y reinicia el flujo completo (`Líderes → 1ª Suficiencia → Recursos Materiales → 2ª Suficiencia`).

**Errores posibles:**

- `400 Bad Request` / `400 InvalidPurchaseRequestError`: validaciones de campos o importes descuadrados.
- `403 Forbidden`: usuario sin rol `solicitante`.
- `404 PurchaseRequestNotFoundError`: la solicitud no existe o pertenece a otro solicitante.
- `409 InvalidStatusTransitionError`: la solicitud no está en alguno de los 4 estados de rechazo editables.
- `422 ActivityWithoutLeaderError` / `ActivityNotInComponentError`: alguna actividad ya no tiene líder activo o no pertenece al componente.

### 4. Gestión de Proveedores (`/api/v1/providers`, exclusivo `recursos_materiales`)

Todas las rutas de `/api/v1/providers` exigen usuario activo con rol `recursos_materiales` (`403 Forbidden` para otros roles). Los proveedores nuevos se registran desde la bandeja `"Proveedores"` (sin alta rápida desde las pantallas de compra).

| Método y ruta                 | Propósito                                   | Body / Query                                                                                                                       | Respuesta                                                                                                                   |
| ----------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/providers`       | Listar proveedores (ya existente, ampliado) | Query opcional: `active` (`true` \| `false`; sin filtro o `all` según bandeja), `search` (nombre o RFC)                            | `200`, `Provider[]` con campos completos (`id`, `rfc`, `name`, `isActive`, `phone`, `email`, `bank`, `clabe`, `taxAddress`) |
| `GET /api/v1/providers/:id`   | Detalle de un proveedor                     | —                                                                                                                                  | `200`, `Provider`                                                                                                           |
| `POST /api/v1/providers`      | Alta de proveedor                           | `rfc` (12–13 chars, se normaliza a mayúsculas), `name` y `taxAddress` (obligatorios) y opcionales: `phone`, `email`, `bank`, `clabe` | `201`, `Provider` creado con `isActive: true`                                                                               |
| `PATCH /api/v1/providers/:id` | Completar, editar o desactivar/reactivar    | Cualquier subconjunto de `rfc`, `name`, `isActive`, `phone`, `email`, `bank`, `clabe`, `taxAddress`                                | `200`, `Provider` actualizado                                                                                               |

- **Domicilio fiscal (`taxAddress`):** el objeto conserva sus llaves (`tipo_vialidad`, `calle`, …, `codigo_postal`); desde el 11-dic se guarda en columnas `tax_*` de `providers` en lugar de JSON, sin cambio de llaves para el front. Desde el 11-dic los 13 campos son **obligatorios** en `POST`; en `PATCH` `taxAddress` es opcional, pero si se envía debe venir completo (reemplaza el domicilio) y `null` se rechaza. `codigo_postal` solo admite números, máximo 5 dígitos. Si falta un campo o no cumple, responde `400` indicando cuál (p. ej. `Campo 'taxAddress.calle' inválido: es obligatorio.`).
- **Sin borrado físico:** para dar de baja un proveedor se envía `PATCH /api/v1/providers/:id` con `{ "isActive": false }` (preservando la integridad referencial de compras y cuadros comparativos históricos).
- **Errores posibles:** `400 Bad Request` (RFC con longitud distinta a 12–13 caracteres o formato inválido, campos inválidos), `403 Forbidden`, `404 ProviderNotFoundError`, `409 ProviderRfcAlreadyExistsError` (RFC duplicado).

### 5. Servicios Administrativos ("Revisa") y vista previa del reverso de solicitud

#### Bandeja `review` (exclusiva `servicios_administrativos`)

- `GET /api/v1/purchase-requests/review`: lista paginada (`status`, `statusGroup`, `search`, `page`, `limit`). Muestra únicamente solicitudes desde `APRUEBA_SUFICIENCIA` (`por_validar` → `"Por finalizar"`), `AUTORIZA_ORDEN_COMPRA` (`en_proceso`) y `FINALIZADA` (`aprobadas` → `"Finalizadas"`).
- `GET /api/v1/purchase-requests/review/summary`: conteos por etapa (`por_validar`, `en_proceso`, `aprobadas`, `rechazadas`).
- `GET /api/v1/purchase-requests/review/:id`: regresa el `PurchaseRequestView` completo (montos estimados y finales, `comparativeChart`, `technicalAnnex`, `awardedProvider` e historial).
- `POST /api/v1/purchase-requests/review/:id/authorize-purchase-order` (11-dic): acción **"Autorizar orden de compra"** (solo `COMPRA_ADJ_DIRECTA`). Body opcional `{ justification }`. Transiciona `APRUEBA_SUFICIENCIA` → `AUTORIZA_ORDEN_COMPRA`, inserta en historial `decision: "APROBADO"` y regresa el `PurchaseRequestView` (`200 OK`).
  - **Errores posibles:** `403`, `404 PurchaseRequestNotFoundError`, `409 InvalidStatusTransitionError` (no está en `APRUEBA_SUFICIENCIA`), `409 InvalidPurchaseTypeForActionError` (modalidad distinta de `COMPRA_ADJ_DIRECTA`).
- `POST /api/v1/purchase-requests/review/:id/finalize`: acción **"Finalizar"**. Sin body obligatorio. En `COMPRA_ADJ_DIRECTA` transiciona `AUTORIZA_ORDEN_COMPRA` → `FINALIZADA` (exige orden de compra); en Mostrador, Invitación y Licitación transiciona `APRUEBA_SUFICIENCIA` → `FINALIZADA` sin orden de compra (actualizado el 21-dic).
  - **Errores posibles:** `403 Forbidden` (sin rol `servicios_administrativos`), `404 PurchaseRequestNotFoundError` (no existe o aún no es visible), `409 InvalidStatusTransitionError` (no está en `AUTORIZA_ORDEN_COMPRA`), `409 PurchaseOrderRequiredError` (Recursos Materiales aún no genera la orden).
- `PurchaseRequestView.hasPurchaseOrder` (`boolean`, todas las bandejas): `true` si ya existe la orden de compra. El front lo usa para deshabilitar "Finalizar".

#### Consulta en solo lectura de Cuadro Comparativo y Anexo Técnico

- `GET /api/v1/comparative-charts/:id` y `GET /api/v1/technical-annexes/:id` ahora permiten acceso **`GET` de solo lectura** a usuarios activos con rol `servicios_administrativos` cuando la solicitud esté en `APRUEBA_SUFICIENCIA` o `FINALIZADA`.
- El listado en bandejas (`GET /comparative-charts`, `GET /technical-annexes`), creación, edición y eliminación continúan exclusivos de `recursos_materiales`.

#### Campos de `awardedProvider` en `PurchaseRequestView` (para vista previa del reverso)

- `PurchaseRequestView.awardedProvider` se amplía con los datos bancarios y de contacto existentes en `providers`:
  `{ id, rfc, name, bank, clabe, email }` (`bank`, `clabe` y `email` como `string | null`).
- Por ahora la generación `.xlsx` en el servidor queda pendiente; el front arma la vista previa de **"Imprimir reverso de solicitud"** (`formato-pagina2-solicitud`) con estos datos cuando `status === 'FINALIZADA'`.

### Qué hacer en el front (`sigmas`)

- **Esquemas, etapas e historial (`src/features/solicitudes/schemas/purchaseRequest.js`, `RequestHistory.jsx`):**
  - Reincorporar `RECHAZA_RECURSOS`, agregar `FINALIZADA` y eliminar los 6 estados viejos (`APRUEBA_REVISION`, `RECHAZA_REVISION`, `AUTORIZA_DIRECCION`, `RECHAZA_DIRECCION`, `APRUEBA_FISCAL`, `RECHAZA_FISCAL`) en `REQUEST_STATUSES`; actualizar `tests/purchaseRequests.test.mjs`.
  - Ampliar `awardedProvider` en `purchaseRequestSchema` con `bank`, `clabe` y `email` (`nullable()`).
  - Aceptar `decision: 'REENVIADO'` en el esquema de `history` y mostrarlo en la línea de tiempo (`Editó y reenvió...`).
- **Rechazo en Recursos Materiales:**
  - Agregar botón **"Rechazar solicitud"** para `recursos_materiales` en detalle (`ResourcesWorkflowSection.jsx`), `ComparativeChartPage.jsx` y `TechnicalAnnexPage.jsx` mientras el estado sea `AUTORIZA_SUFICIENCIA` o `EN_REVISION_RECURSOS`.
  - Si la solicitud tiene Cuadro Comparativo o Anexo Técnico guardado, el modal de rechazo debe mostrar una **advertencia clara** indicando que dicho documento se eliminará al confirmar el rechazo.
- **Edición y reenvío por solicitante:**
  - Actualizar los textos de confirmación de rechazo de líderes y ambas suficiencias (ya no son definitivos).
  - En `PurchaseRequestDetail.jsx`, para el solicitante en cualquiera de los 4 estados de rechazo (`RECHAZA_LIDER`, `RECHAZA_SUFICIENCIA`, `RECHAZA_RECURSOS`, `RECHAZA_SUFICIENCIA_FINAL`), mostrar el botón **"Editar y reenviar solicitud"** hacia la vista de edición en `NewRequest.jsx`, mostrando arriba la justificación del rechazo y consumiendo `PUT /api/v1/purchase-requests/mine/:id`.
- **Proveedores (solo bandeja):**
  - Agregar la bandeja **"Proveedores"** en el menú de Recursos Materiales para listar, buscar, filtrar activos/inactivos, dar de alta nuevos proveedores, editar/completar sus campos y desactivar/reactivar vía `GET`/`POST`/`PATCH /api/v1/providers`. (No se agrega botón rápido en las pantallas de compra).
- **Servicios Administrativos (`servicios_administrativos`) y reverso de solicitud:**
  - Habilitar la bandeja de `servicios_administrativos` (`inbox: 'review'`) con las vistas **"Por finalizar"** (`APRUEBA_SUFICIENCIA`) y **"Finalizadas"** (`FINALIZADA`).
  - Mostrar el detalle completo (montos estimados y reales, más el acceso en solo lectura al Cuadro Comparativo / Anexo Técnico desde el detalle) y únicamente el botón **"Finalizar"** (`POST /api/v1/purchase-requests/review/:id/finalize`).
  - En el detalle del **solicitante** (`inbox === 'mine'`) cuando `status === 'FINALIZADA'`, mostrar el botón **"Imprimir reverso de solicitud"** para abrir la vista previa del formato página 2 (`formato-pagina2-solicitud`) precargada con `awardedProvider.name`, `totalAmountFinal` + cantidad con letra, `awardedProvider.bank`, `awardedProvider.clabe` y `awardedProvider.email`.

---

## ✅ Excel del Cuadro Comparativo y Orden de compra

**Por qué:** Recursos Materiales necesita descargar el Cuadro Comparativo y la Orden de compra en el formato oficial, y la orden se tiene que guardar. Reglas en `BUSINESS_RULES.md`, sección "Orden de compra".

### Descargas en Excel (`.xlsx`)

- Las rutas de descarga responden el archivo con `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` y `Content-Disposition: attachment; filename="..."`.
- CORS ahora expone `Content-Disposition` (`exposedHeaders` en `main.ts`) para que el front lea el nombre del archivo.
- Los archivos salen sin logos, encabezado ni firmas, con bloques marcados para pegarlos, y sin fórmulas.

### Nuevo: `GET /api/v1/comparative-charts/:id/xlsx`

- Mismos permisos y errores que `GET /api/v1/comparative-charts/:id` (solo `recursos_materiales`, `404` si no existe).
- Nombre del archivo: `cuadro-comparativo-{folio}.xlsx`.

### Nuevos endpoints de Orden de compra (`/api/v1/purchase-orders`)

Exclusivos para usuarios activos con rol `recursos_materiales` (`403` para cualquier otro rol):

| Método y ruta | Propósito | Notas |
|---|---|---|
| `GET /api/v1/purchase-orders/request/:purchaseRequestId` | Orden de la solicitud o borrador para generarla | Regresa `{ order, draft }`: si ya existe, `order` trae la orden y `draft` es `null`; si no, `order` es `null` y `draft` trae lo necesario para el diálogo |
| `GET /api/v1/purchase-orders/:id` | Detalle de una orden | `404` si no existe |
| `GET /api/v1/purchase-orders/:id/xlsx` | Excel de la orden | Nombre del archivo: `orden-de-compra-{folio}.xlsx` |
| `POST /api/v1/purchase-orders` | Generar y guardar la orden | `201` con la orden. Solo en `AUTORIZA_ORDEN_COMPRA`. Una orden por solicitud |

- **`draft`:** `purchaseRequestId`, `procedureNumber` (folio), `purchaseType`, `priceSource`, `provider` (`id`, `name`, `rfc`, `address`, `phone`, `email`), `deliveryAddress` (la de la última orden o `null`), `deliveryDate` (la del Cuadro o `null`), `lines` (con `suggestedUnitPrice`, que puede ser `null`) y los montos aprobados `subtotal`, `iva`, `retentionIva`, `retentionIsr` y `total`.
- **Cambió el 18-dic:** se quitaron `priceSource`, `TECHNICAL_ANNEX`, `CAPTURED` y los campos de captura de precios e impuestos. Ver "Compra de mostrador con registro final".
- **`priceSource`** dice qué se captura:
  - `COMPARATIVE_CHART`: precios del Cuadro, no se mandan.
  - `TECHNICAL_ANNEX`: precios del Anexo; se pueden corregir mandando `unitPrices`. Deben sumar el `subtotal` aprobado.
  - `CAPTURED` (Compra de mostrador): se mandan `unitPrices`, `iva`, `retentionIva` y `retentionIsr`. Importe + IVA − retenciones debe ser igual al `total` aprobado.
- **Orden (`order`):** `id`, `purchaseRequestId`, `orderDate`, `procedureNumber`, `provider`, `deliveryAddress`, `deliveryDate`, `lines` (`productItemId`, `position`, `budgetItemCode`, `description`, `measurementUnitName`, `quantity`, `unitPrice`, `amount`), los cinco montos, `amountInWords` y `createdAt`. Las fechas van como `YYYY-MM-DD`.
- **Body de `POST`:**
  ```json
  {
    "purchaseRequestId": "uuid",
    "deliveryAddress": "Paseo del Agrarismo No. 2000, Mixquiahuala de Juárez, Hidalgo",
    "deliveryDate": "2026-07-20",
    "unitPrices": [{ "productItemId": "uuid", "unitPrice": 58.0 }],
    "iva": 1616.3,
    "retentionIva": 0,
    "retentionIsr": 0
  }
  ```
  - `deliveryAddress` siempre (1 a 500 caracteres).
  - `deliveryDate` solo si el `draft.deliveryDate` es `null`.
  - `unitPrices` solo si `priceSource` no es `COMPARATIVE_CHART`.
  - `iva`, `retentionIva` y `retentionIsr` solo en `CAPTURED`.
- **Errores:**
  - `400 PurchaseOrderValidationError` (o `Bad Request` de DTO): falta el domicilio o la fecha, falta un precio, importes negativos o con más de 2 decimales, o los importes no cuadran con lo aprobado (el mensaje dice cuánto suma y cuánto se aprobó).
  - `404 PurchaseOrderNotFoundError`: no existe la orden.
  - `409 PurchaseOrderAlreadyExistsError`: la solicitud ya tiene orden.
  - `409 PurchaseOrderRequestInvalidError`: la solicitud no existe, no está en `AUTORIZA_ORDEN_COMPRA` o no tiene proveedor adjudicado.

**Base de datos:** tablas nuevas `purchase_orders` (una por solicitud) y `purchase_order_items`, en la misma migración. Hay que recrear la base.

**Qué hacer en el front (`sigmas`):**
- `shared/api/http.js` acepta `responseType: 'blob'` y regresa `{ blob, filename }`; `shared/utils/descargarArchivo.js` lo descarga.
- Cuadro Comparativo: botón de descarga en la vista previa (`ExcelPreviewDialog.jsx`), deshabilitado mientras haya cambios sin guardar.
- Orden de compra (`src/features/orden-compra/`): tarjeta en el detalle de Recursos Materiales cuando la solicitud está en `AUTORIZA_ORDEN_COMPRA` (generar) o `FINALIZADA` (consultar y descargar). Abre un diálogo con la vista previa del Excel donde solo se editan los campos que pide `priceSource`, y bloquea "Generar" mientras los importes no cuadren.

---

## ✅ Descarga de la solicitud (página 1)

**Por qué:** cuando Suficiencia aprueba los montos finales, el solicitante imprime la solicitud para recabar firmas. Reglas en `BUSINESS_RULES.md`, sección 14.1.

### Nuevo: `GET /api/v1/purchase-requests/mine/:id/xlsx`

- Solo usuarios activos con rol `solicitante`, y solo sus propias solicitudes.
- Disponible en `APRUEBA_SUFICIENCIA`, `AUTORIZA_ORDEN_COMPRA` y `FINALIZADA`.
- Responde el archivo como las demás descargas (`Content-Type` de Excel y `Content-Disposition`). Nombre: `solicitud-{folio}.xlsx`.
- Contenido: campos 1 a 27 del formato oficial, con su misma distribución: folio, fecha, cabecera con claves y regla `VARIOS`, partidas con importe final (mínimo 6 renglones), totales finales, justificación y los 6 recuadros de firma con su cargo. Se precargan los nombres del solicitante y del líder de la actividad (con varias filas, el de la primera); los demás se escriben en el Excel. Sin logos ni encabezado: deja un bloque marcado para pegarlos.
- **Errores:**
  - `403 Forbidden`: sin rol `solicitante`.
  - `404 PurchaseRequestNotFoundError`: no existe o no es del usuario.
  - `409 RequestDocumentNotAvailableError`: la solicitud todavía no llega a `APRUEBA_SUFICIENCIA`.

**Qué hacer en el front (`sigmas`):** botón "Descargar solicitud" en el detalle de la solicitud del solicitante, visible desde `APRUEBA_SUFICIENCIA`. Usa `responseType: 'blob'` y `descargarArchivo`, como el Cuadro Comparativo y la Orden de compra.

### Nuevo: `GET /api/v1/purchase-requests/mine/:id/form`

**Por qué:** el solicitante quiere ver la página 1 antes de descargarla. Esta ruta regresa en JSON los mismos datos con los que se arma el Excel, así la vista previa y el archivo no pueden diferir.

- Mismos permisos, estados y errores que `GET /mine/:id/xlsx`.
- Respuesta:
  ```json
  {
    "folio": "00267",
    "createdAt": "2026-12-03T17:20:00.000Z",
    "requestingArea": "CIENCIAS BÁSICAS",
    "fundingSource": { "code": "11", "name": "RECURSO FISCAL" },
    "component": { "code": "01", "name": "ESTUDIANTES DEL NIVEL SUPERIOR..." },
    "activity": { "code": "01", "name": "SEGUIMIENTO AL PROCESO..." },
    "administrativeUnit": { "code": "1000", "name": "DIRECCIÓN ACADÉMICA" },
    "items": [
      { "budgetItem": "21101", "quantity": 10, "measurementUnit": "Pieza", "description": "...", "amount": 1250.5 }
    ],
    "totals": { "subtotal": 1250.5, "iva": 200.08, "retentionIva": 0, "retentionIsr": 0, "total": 1450.58 },
    "justification": "...",
    "signatures": [
      [
        { "title": "SOLICITA", "position": "", "name": "Ing. Ana López" },
        { "title": "LÍDER DE LA ACTIVIDAD", "position": "", "name": "Mtro. Juan Pérez" },
        { "title": "SUFICIENCIA PRESUPUESTAL", "position": "DIRECTOR(A) DE PLANEACIÓN Y VINCULACIÓN", "name": "" }
      ],
      [ "...los otros 3 recuadros..." ]
    ]
  }
  ```
- La cabecera ya viene con la regla `VARIOS` aplicada y en mayúsculas, como sale en el Excel. `name` vacío significa que el nombre se escribe a mano.
- `items` trae solo las partidas reales; el Excel completa hasta 6 renglones vacíos.

**Qué hacer en el front (`sigmas`):** el botón de la solicitud abre una vista previa con estos datos (sin calcular nada en el front) y, dentro, el botón "Descargar Excel" que llama a `GET /mine/:id/xlsx`.

### Nuevo: `GET /api/v1/purchase-requests/mine/:id/reverse/xlsx`

- Solo usuarios activos con rol `solicitante`, y solo sus propias solicitudes.
- Disponible cuando Recursos Materiales ya generó la orden de compra (`hasPurchaseOrder: true`).
- Nombre del archivo: `solicitud-{folio}-reverso.xlsx`.
- Contenido: campos 28 a 30 con la misma distribución que el formato impreso. El importe neto y la cantidad con letra salen del **total de la orden**; banco, CLABE y correo, del proveedor adjudicado; fecha de pedido y de entrega, de la orden. Recepción (campo 29), sellos y factura quedan en blanco.
- **Errores:** `403` sin rol `solicitante`, `404 PurchaseRequestNotFoundError` si no existe o no es del usuario, `409 RequestDocumentNotAvailableError` si todavía no hay orden.

**Qué hacer en el front (`sigmas`):** botón "Descargar reverso" en el detalle del solicitante. Visible y deshabilitado con etiqueta ámbar mientras `hasPurchaseOrder` sea `false`; habilitado cuando sea `true`.

### Nuevo: `GET /api/v1/purchase-requests/mine/:id/reverse`

**Por qué:** la vista previa del reverso tomaba el importe de `totalAmountFinal` de la solicitud, y el Excel toma el total de la orden. Esta ruta regresa en JSON los mismos datos con los que se arma el Excel, así ambos coinciden.

- Mismos permisos, condición y errores que `GET /mine/:id/reverse/xlsx`.
- Respuesta:
  ```json
  {
    "folio": "5",
    "providerName": "Alberto Reyes Gómez",
    "netAmount": 50,
    "amountInWords": "CINCUENTA PESOS 00/100 M.N.",
    "bank": "Banamex",
    "clabe": "0023 1170 0233 2270 45",
    "email": "argoservicios1@yahoo.com",
    "orderDate": "2026-12-14",
    "deliveryDate": "2026-12-20"
  }
  ```
- `providerName`, `netAmount` y `amountInWords` salen de la orden; `bank`, `clabe` y `email`, del proveedor adjudicado (texto vacío si no los tiene). Las fechas van como `YYYY-MM-DD`.

**Qué hacer en el front (`sigmas`):** la vista previa del reverso usa estos datos en lugar de `totalAmountFinal`, `awardedProvider` y la cantidad con letra calculada en el front.

---

## ✅ Reporte de Evaluación a Proveedores

**Por qué:** Recursos Materiales genera el *Reporte de Evaluación a Proveedores* directamente desde la bandeja `"Proveedores"` seleccionando un rango de fechas en calendario, con base en las solicitudes `FINALIZADA` que cuentan con Cuadro Comparativo (`BUSINESS_RULES.md`, sección 16).

### Nuevo: `GET /api/v1/providers/evaluation-report?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD`

- Solo usuarios activos con rol `recursos_materiales`.
- Query params obligatorios: `startDate` y `endDate` en formato `YYYY-MM-DD`, con `startDate <= endDate`.
- Respuesta:
  ```json
  {
    "startDate": "2026-04-01",
    "endDate": "2026-06-30",
    "periodLabel": "PERIODO DEL 01 DE ABRIL AL 30 DE JUNIO DEL 2026",
    "rows": [
      {
        "providerId": 12,
        "providerName": "GSAU Pachuca, S.A. de C.V.",
        "precio": 9,
        "tiempoEntrega": 8,
        "tiempoRespuesta": 9,
        "financiamiento": 7,
        "garantia": 8,
        "total": 41,
        "result": "CONFIABLE"
      }
    ]
  }
  ```
- Incluye únicamente proveedores adjudicados en solicitudes `FINALIZADA` con Cuadro Comparativo dentro del periodo; muestra una fila por proveedor en orden alfabético (tomando su evaluación finalizada más reciente si ganó más de una vez en el periodo). Si no hay registros, responde `200` con `rows: []`.
- Los puntajes de los 5 criterios (`0–9`) y `total` (`0–45`) se toman tal como están guardados en el Cuadro Comparativo; `result` es `"CONFIABLE"` cuando `total >= 6` y `"NO CONFIABLE"` cuando `total <= 5`.
- **Errores:**
  - `400 Bad Request` (`ValidationPipe` / validación de rango): falta `startDate` o `endDate`, formato distinto a `YYYY-MM-DD` o `startDate > endDate`.
  - `403 Forbidden`: sin rol `recursos_materiales` o usuario inactivo.

### Nuevo: `GET /api/v1/providers/evaluation-report/xlsx?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD`

- Mismos permisos, query params y errores que `GET /api/v1/providers/evaluation-report`.
- Responde el archivo con `Content-Type` de Excel y `Content-Disposition` usando el nombre `reporte-evaluacion-proveedores-{startDate}_{endDate}.xlsx`.
- Contenido: título del reporte, `periodLabel`, tabla con las 8 columnas del formato oficial (`PROVEEDORES`, 5 criterios, `TOTAL` y `RESULTADO`, sin `Fecha` ni `No. Solicitud`) y bloques marcados para pegar el encabezado institucional arriba y las firmas (`ELABORÓ` / `Vo. Bo.`) al final; sin logos, encabezado, firmas ni fórmulas.

**Base de datos:** no requiere tablas ni columnas nuevas; consulta `purchase_requests`, `purchase_request_history`, `comparative_charts`, `comparative_chart_providers`, `comparative_chart_evaluations` y `providers`.

**Qué hacer en el front (`sigmas`):** desde la bandeja `"Proveedores"`, habilitar el acceso al Reporte de Evaluación a Proveedores con selector de rango de fechas en calendario (`startDate`, `endDate`), mostrar la vista previa con los datos de `GET /api/v1/providers/evaluation-report` (sin recalcular totales ni resultados en el front, mostrando estado vacío cuando `rows` venga vacío) y el botón `"Descargar Excel"` llamando a `GET /api/v1/providers/evaluation-report/xlsx` con `responseType: 'blob'` y `descargarArchivo`.
## ✅ Documentos en solo lectura para Servicios Administrativos

**Por qué:** Servicios Administrativos autoriza y finaliza la solicitud, así que necesita ver todos los documentos. Solo los consulta; no descarga ninguno. Reglas en `BUSINESS_RULES.md`, sección 14.1.

### Nuevos endpoints (solo `servicios_administrativos`)

| Método y ruta | Regresa | Disponible |
|---|---|---|
| `GET /api/v1/purchase-requests/review/:id/form` | Datos de la página 1, igual que `GET /mine/:id/form` | Siempre que la solicitud esté en su bandeja (`APRUEBA_SUFICIENCIA`, `AUTORIZA_ORDEN_COMPRA` o `FINALIZADA`) |
| `GET /api/v1/purchase-requests/review/:id/reverse` | Datos del reverso, igual que `GET /mine/:id/reverse` | Cuando ya existe la orden de compra |
| `GET /api/v1/purchase-requests/review/:id/purchase-order` | La orden con el mismo formato que `GET /purchase-orders/:id` | Cuando ya existe la orden de compra |

- El Cuadro Comparativo y el Anexo Técnico ya se consultaban con `GET /comparative-charts/:id` y `GET /technical-annexes/:id`.
- **Errores:**
  - `403 Forbidden`: sin rol `servicios_administrativos`.
  - `404 PurchaseRequestNotFoundError`: la solicitud no existe o no está en su bandeja.
  - `409 RequestDocumentNotAvailableError`: todavía no hay orden de compra (reverso y orden).
- Los mensajes del `409` cambian a "… está disponible cuando …", porque ahora también los recibe quien solo consulta. El código de error no cambia.

**Qué hacer en el front (`sigmas`):** en el detalle de Revisa, una fila de documentos con Solicitud, Cuadro o Anexo, Orden de compra y Reverso. Abren las mismas vistas previas sin el botón de descargar. Orden y reverso quedan deshabilitados con aviso ámbar mientras `hasPurchaseOrder` sea `false`.

---

## ✅ Excel del Anexo Técnico

**Por qué:** el Anexo Técnico solo tenía vista previa en pantalla y el botón de descarga estaba deshabilitado. Reglas `AT-16`, `AT-19` y `AT-20` en `BUSINESS_RULES.md`.

### Nuevo: `GET /api/v1/technical-annexes/:id/xlsx`

- Solo `recursos_materiales`, igual que guardar o editar el anexo. Servicios Administrativos lo consulta con `GET /technical-annexes/:id`, sin descarga.
- Nombre del archivo: `anexo-tecnico-{folio}.xlsx`.
- Contenido: hoja horizontal con las 15 columnas de `previewRows` (campos 1 a 14 del formato oficial más "MES DE PROGRAMACIÓN DEL RECURSO"), un renglón por partida.
- Igual que el ejemplo real, no lleva el renglón con los números de campo (1 a 14), Subtotal, IVA, Total ni firmas.
- El encabezado institucional va como bloque marcado para pegarlo, igual que en los otros formatos.
- **Errores:** `403` sin rol `recursos_materiales` y `404 TechnicalAnnexNotFoundError` si no existe.

**Qué hacer en el front (`sigmas`):**
- La vista previa del anexo se ve igual que el Excel.
- El botón "Descargar Excel (.xlsx)" se habilita y llama a esta ruta.

---

## ✅ Registro final en Invitación y Licitación

> **Reemplazado el 18-dic y el 21-dic:** desde el 18-dic aplica también a `COMPRA_MOSTRADOR`, y desde el 21-dic transiciona a `APRUEBA_SUFICIENCIA` (no a `FINALIZADA`) para que Servicios Administrativos finalice. Ver "Servicios Administrativos en todas las modalidades y cierre de registro final (21-dic)".

**Por qué:** en Invitación y Licitación el estudio de mercado, el presupuesto y el contrato se resuelven fuera del sistema. Cuando Recursos Materiales captura el proveedor y el monto, ya son los definitivos, así que la solicitud termina ahí. Reglas `IL-01` a `IL-07` (sección 11.5), `CC-01` y `AT-06` en `BUSINESS_RULES.md`.

### Nuevo: `POST /api/v1/purchase-requests/resources/:id/register-final`

- Solo `recursos_materiales`. Solo en `EN_REVISION_RECURSOS` y con modalidad `COMPRA_INVITACION` o `COMPRA_LICITACION`.
- Exige el Anexo Técnico guardado.
- Pasa la solicitud a `FINALIZADA` y registra el historial con `APROBADO` (`IL-01`). No pasa por Suficiencia ni por Servicios Administrativos (`IL-02`, `IL-03`).
- **Body:**
  ```json
  {
    "awardedProviderId": 12,
    "finalSubtotal": 10101.9,
    "finalIva": 1616.3,
    "componentFinalAmounts": [
      { "requestComponentId": "uuid", "finalAmount": 11718.2 }
    ]
  }
  ```
  - `awardedProviderId`, `finalSubtotal` (`> 0`) y `finalIva` (`>= 0`) son obligatorios.
  - `componentFinalAmounts` es opcional, igual que en `send-to-sufficiency`: si hay varias actividades, reparte el monto final entre ellas.
- Guarda `totalAmountFinal = round(finalSubtotal + finalIva, 2)`, retenciones en `0` y `product_items[].finalAmount` en `0`, porque el importe por partida no se conoce (`IL-06`).
- **Respuesta:** `200` con el `PurchaseRequestView` actualizado.
- **Errores:**
  - `400` si falta un campo del body o no cumple.
  - `403` sin rol `recursos_materiales`.
  - `404` si la solicitud no existe.
  - `409 InvalidStatusTransitionError` si la solicitud no está en `EN_REVISION_RECURSOS`.
  - `409 InvalidPurchaseTypeForActionError` si la modalidad no es Invitación ni Licitación.
  - `409 TechnicalAnnexRequiredError` si falta el Anexo Técnico.
  - `422 ProviderNotFoundOrInactiveError` si el proveedor no existe o está inactivo.

### Cambios en rutas existentes

- **`POST /resources/:id/send-to-sufficiency`:**
  - Solo acepta `COMPRA_MOSTRADOR` y `COMPRA_ADJ_DIRECTA`. Con Invitación o Licitación responde `409 InvalidPurchaseTypeForActionError`.
  - El body queda solo con `componentFinalAmounts` (opcional). Ya no recibe `awardedProviderId`, `finalSubtotal` ni `finalIva`.
  - Se elimina `TechnicalAnnexAwardIncompleteError`.
- **Cuadro Comparativo:** solo se permite en `COMPRA_ADJ_DIRECTA` (`CC-01`). En Invitación y Licitación, crear un cuadro responde `409 ComparativeChartRequestInvalidError` ("Esta modalidad de compra no utiliza Cuadro Comparativo.").
- **Bandeja de Servicios Administrativos (`GET /purchase-requests/review`):** ya no muestra solicitudes de Invitación ni Licitación (`IL-03`).
- **Estados:** se permite la transición `EN_REVISION_RECURSOS → FINALIZADA`, solo por esta ruta.

### Documentos del solicitante en Invitación y Licitación (sin orden de compra)

- **Página 1** (`GET /mine/:id/form` y `/mine/:id/xlsx`): disponible en `FINALIZADA`. `items[].amount` llega en `null` y el Excel deja el importe de cada renglón en blanco (`IL-06`). Los totales sí salen del registro final.
- **Reverso** (`GET /mine/:id/reverse` y `/mine/:id/reverse/xlsx`): disponible en `FINALIZADA` sin orden de compra (`IL-04`).
  - `providerName` y los datos bancarios salen del proveedor registrado.
  - `netAmount` es `totalAmountFinal` y `amountInWords` se calcula de ese monto.
  - `orderDate` y `deliveryDate` llegan en `null` y el Excel las deja en blanco (`IL-05`).
- **Cambio de tipo en la respuesta:** `RequestFormItem.amount` pasa a `number | null` y `RequestReverseForm.orderDate` / `deliveryDate` pasan a `string | null`. En las demás modalidades siguen llegando con valor.
- **Errores:** antes de `FINALIZADA` responden `409 RequestDocumentNotAvailableError` con "… está disponible cuando Recursos Materiales registra el proveedor y el monto final."

**Qué hacer en el front (`sigmas`):**
- En Recursos Materiales, para Invitación y Licitación, cambiar "Enviar a Suficiencia" por "Registrar proveedor y monto final", que llama esta ruta con el mismo formulario de proveedor, subtotal e IVA.
- Quitar la opción de Cuadro Comparativo en esas modalidades.
- `send-to-sufficiency` deja de mandar `awardedProviderId`, `finalSubtotal` y `finalIva`.
- En "Mis solicitudes", habilitar "Imprimir solicitud" y el reverso en `FINALIZADA` para Invitación y Licitación, sin esperar la orden de compra. Las vistas previas muestran en blanco el importe `null` y las fechas `null`.

---

## ✅ Anexo Técnico: partidas tomadas de la solicitud

**Por qué:** las especificaciones y el P.U. de cada partida no se editan en el Anexo. Si los mandara el front, se podrían alterar llamando la API directo. Reglas `AT-14` y `AT-15` en `BUSINESS_RULES.md`.

### Cambio en `POST /api/v1/technical-annexes` y `PUT /api/v1/technical-annexes/:id`

- El body ya **no lleva `items`**. Solo `educationalProgram`, `projectCode`, `projectName` y `resourceScheduleMonth` (todos opcionales), más `purchaseRequestId` en `POST`.
- Si se manda `items`, responde `400` (campo no permitido).
- La API arma cada renglón con la partida de la solicitud:
  - `technicalSpecifications` = descripción del producto.
  - `unitPrice` = `estimatedUnitPrice` de la solicitud.
  - `amount` = `estimatedAmount` en una sola distribución o el importe asignado a cada fila si se divide.
- La respuesta (`TechnicalAnnexDetailView`) no cambia.

**Qué hacer en el front (`sigmas`):**
- La tabla de partidas del anexo queda solo de lectura, también al editar.
- Dejar de mandar `items` al guardar o actualizar.

---

## ✅ Fechas en la zona horaria de la institución

**Por qué:** el día se calculaba con la zona horaria del servidor. Si la API corre en UTC, algo hecho después de las 6:00 p. m. en México salía con el día siguiente.

### Qué cambia

- **Página 1 de la solicitud en Excel** (`GET /mine/:id/xlsx`): la `FECHA` sale del día de `createdAt` en `America/Mexico_City`, igual que la vista previa del front.
- **Cuadro Comparativo** (`POST` y `PUT /api/v1/comparative-charts`): si no se manda `chartDate`, se guarda el día de hoy en `America/Mexico_City`.
- La zona está en la constante `INSTITUTION_TIME_ZONE` (`src/business/dates.ts`). No requiere configurar nada en el servidor.
- El contrato (body, respuesta y errores) no cambia.

**Qué hacer en el front (`sigmas`):** nada.

---

## ✅ Conexión a MariaDB en la zona horaria de la API

**Por qué:** el conector lee las fechas de MariaDB como texto y las interpreta en la zona horaria de Node. Si la base corre en otra zona (por ejemplo, MariaDB en Docker con UTC y la API en México), cada fecha llegaba recorrida por la diferencia: 6 horas adelantada.

### Qué cambia

- La conexión (`src/infrastructure/mariadb/mariadb.connection.ts`) fija la zona de la sesión con el desfase de Node (`-06:00` en México). Se usa un desfase fijo porque el nombre de la zona requiere que MariaDB tenga cargadas sus tablas de zonas horarias.
- Las fechas y horas de las respuestas salen con la hora real.
- El contrato (body, respuesta y errores) no cambia.
- **Datos ya guardados:** las fechas que la API guardó desde un `Date` (por ejemplo, las decisiones de los líderes) quedaron recorridas y se verán recorridas al revés. En desarrollo, recrear la base y volver a cargar `db/inserts.sql`. En el servidor, revisarlo antes de desplegar.

**Qué hacer en el front (`sigmas`):** nada.

---

## ✅ Tope del precio unitario

**Por qué:** el precio unitario se limita a 6 enteros y 2 decimales (máximo **$999,999.99**). Es una regla de negocio (decisión 16-dic, ver `BUSINESS_RULES.md`, sección 4).

### Qué cambia

- La constante es `MAX_UNIT_PRICE` en `src/business/money.ts`.
- **Solicitud**. La validación vigente de `estimatedUnitPrice` se describe en la sección «Precio unitario estimado original».
- **Cuadro Comparativo** (`POST` y `PUT /api/v1/comparative-charts`): un `unitCost` mayor responde `400` con `El proveedor N tiene un costo unitario mayor a $999,999.99.`
- **Orden de compra** (`POST /api/v1/purchase-orders`): un `unitPrice` mayor responde `400` con `El precio unitario del renglón N no puede ser mayor a $999,999.99.`
- El body y la respuesta no cambian. No hay cambios en la base de datos.

**Qué hacer en el front (`sigmas`):** no dejar escribir más de 6 enteros en los precios unitarios de "Nueva solicitud", del Cuadro Comparativo y de la Orden de compra. Si llega el `400`, se muestra el `message` como cualquier otro error de validación.

---

## ✅ Reporte RAAS

**Por qué:** Recursos Materiales lleva a mano el RAAS trimestral con todas las solicitudes. El sistema ya tiene buena parte de esos datos, así que genera la hoja con lo que conoce y Recursos Materiales captura el resto en el sistema, por solicitud (`BUSINESS_RULES.md`, sección 17).

### Nuevo: `GET /api/v1/purchase-requests/resources/raas?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD`

- Solo usuarios activos con rol `recursos_materiales`.
- Entran todas las solicitudes, en cualquier estado, creadas en el periodo. Un subfolio usa la fecha de su solicitud original.
- Respuesta (una fila por solicitud o subfolio):
  ```json
  {
    "startDate": "2026-01-01",
    "endDate": "2026-03-31",
    "rows": [
      {
        "purchaseRequestId": "3f1c2a4e-8b7d-4c1a-9e2f-5d6b7a8c9d0e",
        "folio": "565",
        "year": 2026,
        "month": "FEBRERO",
        "requestDate": "2026-02-15",
        "requesterName": "Ing. Ana López",
        "department": "CIENCIAS BÁSICAS",
        "administrativeUnit": "1000",
        "component": "01",
        "activity": "01",
        "budgetItems": "211001, 214001",
        "fundingSources": "Federal/Fiscal",
        "concept": "Papel bond; Tóner",
        "marketStudy": [{ "name": "Proveedor 1", "rfc": "AAA010101AAA", "total": 1160.01 }],
        "modality": "Ad",
        "contractedProvider": {
          "name": "Proveedor 1",
          "rfc": "AAA010101AAA",
          "email": "ventas@proveedor.test",
          "taxAddress": { "calle": "Juárez", "codigo_postal": "42000" }
        },
        "deliveryDate": "2026-03-05",
        "paymentSubtotal": 1000.01,
        "contractAmount": 1160.01,
        "retentionIsr": 0,
        "federal": 580,
        "fiscal": 580.01,
        "ownIncome": null,
        "entry": { "budgetBranch": "11", "contractNumber": null, "paymentMethod": "PPD", "committed": false, "...": null },
        "pendingEntryFields": 27
      }
    ]
  }
  ```
- `concept` son las descripciones de los productos separadas por `; ` (columnas A e AI del Excel).
- `administrativeUnit`, `component` y `activity` traen `"VARIOS"` cuando hay más de uno.
- `modality` es `"Ad"`, `"ICTP"`, `"LP"` o `null` si todavía no tiene tipo de compra.
- `marketStudy` trae hasta 3 proveedores del Cuadro Comparativo por posición. En Mostrador es el proveedor adjudicado. Sin Cuadro, viene vacío.
- Mientras no haya monto final, `contractedProvider`, `paymentSubtotal`, `contractAmount`, `retentionIsr`, `federal`, `fiscal` y `ownIncome` vienen en `null`.
- Federal/Fiscal se divide a la mitad entre `federal` y `fiscal`; la unidad mínima impar (`0.0001`) va a `fiscal`.
- `entry` trae los 32 campos capturados (mismo formato que la respuesta del `PUT .../raas-entry`) y `pendingEntryFields` cuántos de los 29 que no son casilla siguen vacíos.
- Si no hay solicitudes en el periodo, responde `200` con `rows: []`.
- **Errores:**
  - `400 Bad Request`: falta una fecha, no es válida o la inicial es posterior a la final. El `message` se puede mostrar tal cual ("La fecha inicial no puede ser posterior a la fecha final.").
  - `403 Forbidden`: sin rol `recursos_materiales` o usuario inactivo.

### Nuevo: `GET /api/v1/purchase-requests/resources/raas/xlsx?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD`

- Mismos permisos, query params y errores que el JSON.
- Responde el archivo `RAAS_{startDate}_{endDate}.xlsx`, con la hoja trimestral del RAAS (81 columnas, encabezado de 3 renglones), con los datos capturados en sus columnas. La hoja se llama como el trimestre (`ENE-MAR`, …) si el periodo es uno exacto; si no, `RAAS`.

### Nuevo: `GET /api/v1/purchase-requests/resources/raas/preview?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD`

- Mismos permisos, query params y errores que el JSON.
- **Por qué es un endpoint aparte:** la vista previa necesita el encabezado y las 81 columnas; meterlos en el JSON de la bandeja haría pesada cada carga aunque nadie la abra. Sale del mismo código que el Excel, así los dos muestran lo mismo (`RA-17`).
- Respuesta:
  ```json
  {
    "sheetName": "ENE-MAR",
    "headerRows": 3,
    "columns": [
      { "letter": "A", "width": 46.71, "format": null },
      { "letter": "P", "width": 11.43, "format": "date" },
      { "letter": "BI", "width": 11.43, "format": "percentage" }
    ],
    "header": [
      { "row": 1, "column": 2, "rowSpan": 1, "colSpan": 7, "text": "CLAVE PRESUPUESTAL", "fill": "#D9E2F3", "vertical": false },
      { "row": 2, "column": 2, "rowSpan": 2, "colSpan": 1, "text": "AÑO", "fill": "#D9E2F3", "vertical": true }
    ],
    "rows": [["CARPETAS; HOJAS", 2026, "FEBRERO", null, "…"]]
  }
  ```
  - `columns` trae las 81 columnas en orden (A a CC). `format` es `text`, `date`, `money`, `percentage` o `null` (sin formato).
  - `header` trae cada bloque del encabezado con su renglón y columna (desde 1) y cuántos renglones y columnas abarca. Las celdas del encabezado que no están en ningún bloque van en blanco. `fill` es el color de fondo o `null`; `vertical` indica texto girado.
  - `rows` trae una lista por solicitud con un valor por columna, en el mismo orden que `columns`. Fechas `"YYYY-MM-DD"`, importes como número y `null` en lo vacío.

### Nuevo: `PUT /api/v1/purchase-requests/resources/:id/raas-entry`

- Solo usuarios activos con rol `recursos_materiales`. Sirve para cualquier solicitud, en cualquier estado.
- Lo ya capturado no se pide aparte: viene en `entry` de cada fila de `GET .../resources/raas`.
- Body: `{ "entry": { ...campos } }`, con los 32 campos. Fechas `"YYYY-MM-DD"`, importes y porcentaje como número, casillas como `true` o `false`, el resto como texto:
  ```json
  {
    "budgetBranch": "11", "budgetUnit": null, "budgetCategory": null, "expenseObject": null, "budgetProject": null,
    "authorizationLetterNumber": null, "contractNumber": "C-12/2026", "contractDate": "2026-02-28",
    "validityStartDate": null, "validityEndDate": null, "legalRepresentative": null,
    "paymentMethod": "PPD", "invoiceDate": null, "invoiceFolio": null, "invoiceNumber": null,
    "invoiceFiscalFolio": null, "financialResourcesDeliveryDate": null, "contractSigningDate": null,
    "contractExpirationDate": null, "goodsDeliveryDate": null, "advanceAmount": 1500.1,
    "paymentPolicy": null, "paymentDate": null, "instituteBankAccount": "0123456789",
    "penaltyPercentage": 12.5, "penaltyAmount": null, "advanceGuaranteeAmount": null,
    "hiddenDefectsGuaranteeAmount": null, "performanceGuaranteeAmount": null,
    "committed": true, "accrued": false, "paid": false
  }
  ```
- Columna del Excel y tipo de cada campo: `BUSINESS_RULES.md`, sección 17.4.
- Reemplaza la captura completa: un campo ausente, `null` o `""` se guarda vacío (una casilla, sin marcar). El texto se guarda sin espacios al inicio ni al final.
- Responde `200` con la captura guardada: los 32 campos, con `null` en los vacíos y `true` o `false` en las casillas.
- **Errores:**
  - `400 Bad Request` si el `id` no es UUID, o con un `message` que se puede mostrar tal cual si un campo no es válido, por ejemplo: `Fecha del contrato debe ser una fecha válida (AAAA-MM-DD).`, `Método de pago debe ser PPD o PUE.`, `Penalización (%) debe ser un porcentaje entre 0 y 100 con máximo 2 decimales.`, `Monto de anticipo debe ser un importe entre $0.00 y $9,999,999,999.9999 con máximo 4 decimales.`, `Comprometido debe ser verdadero o falso.`, `RM (Ramo) no puede exceder 255 caracteres.`, `El campo 'otro' no pertenece al RAAS.` o `entry debe ser un objeto con los datos del RAAS.`
  - `403 Forbidden`: sin rol `recursos_materiales`.
  - `404 Not Found`: la solicitud no existe.

### Cambio en `GET /api/v1/providers/evaluation-report` y `/xlsx`

- La validación del periodo ahora es compartida con el RAAS. Los mensajes del `400` cambian de `startDate debe tener formato YYYY-MM-DD.` a mensajes como `La fecha inicial no es válida.` y `La fecha inicial no puede ser posterior a la fecha final.`
- El body, la respuesta y los códigos de estado no cambian.

**Base de datos:** tabla nueva `raas_entries` en la migración inicial (una fila por solicitud, una columna por campo capturado). Hay que bajar y volver a subir la base y recargar `db/inserts.sql`.

**Qué hacer en el front (`sigmas`):** agregar al menú de Recursos Materiales la página "Reporte RAAS". Lleva el mismo selector de periodo que el Reporte de Evaluación y el botón `"Vista previa"`, que abre la hoja con `GET .../resources/raas/preview` y, dentro, el botón `"Descargar Excel"` (`GET .../resources/raas/xlsx`, `responseType: 'blob'` y `descargarArchivo`). Debajo va la tabla de solicitudes del periodo con `GET .../resources/raas`, sin recalcular nada, con estado vacío cuando `rows` venga vacío. Cada fila muestra cuántos datos faltan (`pendingEntryFields`) y tiene "Agregar información", que abre un panel lateral con los 32 campos (toma lo guardado de `entry` y guarda con `PUT .../resources/:id/raas-entry`) y muestra el `message` del `400` tal cual.
## ✅ Tope de cantidad por producto

**Por qué:** la cantidad por producto en una solicitud se limita a 5 enteros y 2 decimales (máximo **`99,999.99`**). Es una regla de negocio (decisión 16-dic, ver `BUSINESS_RULES.md`, sección 4).

### Qué cambia

- La constante es `MAX_PRODUCT_QUANTITY` en `src/business/product-item.model.ts`.
- **Solicitud** (`POST /api/v1/purchase-requests` y `PUT /api/v1/purchase-requests/mine/:id`): `CreateProductItemDto` y `ProductItem.create` rechazan con `400` cualquier `quantity > 99999.99` (`productItems.quantity no puede ser mayor a 99,999.99.`).
- El body y la respuesta no cambian. No hay cambios en la base de datos.

**Qué hacer en el front (`sigmas`):** no dejar escribir más de 5 enteros en la cantidad de cada renglón en "Nueva solicitud" (`maxIntegerDigits={5}`) y validar que no exceda `99,999.99`.

---

## ✅ Compra de mostrador con registro final

> **Actualizado el 21-dic:** Mostrador, Invitación y Licitación ahora pasan a `APRUEBA_SUFICIENCIA` y aparecen en la bandeja de Servicios Administrativos para finalizarse sin orden de compra. Ver "Servicios Administrativos en todas las modalidades y cierre de registro final (21-dic)".

**Por qué:** en Compra de mostrador no se hace Cuadro Comparativo, Anexo Técnico ni orden de compra (decisión 18-dic). Recursos Materiales elige el proveedor y captura el monto, y con eso la solicitud termina y el solicitante ya puede imprimir el reverso. Funciona igual que Invitación y Licitación, pero sin Anexo. Reglas `IL-01` a `IL-07` (sección 11.5 de `BUSINESS_RULES.md`).

### Cambio en `POST /api/v1/purchase-requests/resources/:id/register-final`

- Ahora también acepta `COMPRA_MOSTRADOR`. En Mostrador no pide Anexo Técnico; en Invitación y Licitación lo sigue pidiendo (`409 TechnicalAnnexRequiredError`).
- Body, respuesta y demás errores no cambian: `awardedProviderId`, `finalSubtotal`, `finalIva` y `componentFinalAmounts` opcional. La solicitud pasa a `FINALIZADA`.

### Cambios en rutas existentes

- **Se elimina `PATCH /api/v1/purchase-requests/resources/:id/counter-purchase`** y el error `CounterPurchaseIncompleteError`.
- **`POST /resources/:id/send-to-sufficiency`:** solo acepta `COMPRA_ADJ_DIRECTA`. Con Mostrador responde `409 InvalidPurchaseTypeForActionError`.
- **Bandeja de Servicios Administrativos (`GET /purchase-requests/review`):** ya no muestra solicitudes de Mostrador (`IL-03`).
- **Documentos del solicitante:** la página 1 y el reverso de Mostrador funcionan igual que en Invitación y Licitación: disponibles en `FINALIZADA`, `items[].amount` en `null`, `netAmount` = `totalAmountFinal`, y `orderDate` / `deliveryDate` en `null` (`IL-04` a `IL-06`).
- **`PATCH /resources/:id/purchase-type`:** al cambiar de modalidad ya no limpia proveedor ni montos, porque Mostrador ya no los guarda antes del registro final.

### Orden de compra solo con precios del Cuadro Comparativo

La orden solo existe en Adjudicación directa, que siempre tiene Cuadro Comparativo, así que el precio de cada renglón siempre es la cotización del proveedor adjudicado.

- **`GET /api/v1/purchase-orders/request/:purchaseRequestId`:** el `draft` ya no trae `priceSource`, y cada renglón de `lines` trae `unitPrice` (antes `suggestedUnitPrice`); llega en `null` si el proveedor adjudicado no cotizó ese renglón.
- **`POST /api/v1/purchase-orders`:** el body queda con `purchaseRequestId`, `deliveryAddress` y `deliveryDate` (solo si el `draft.deliveryDate` es `null`). Si se manda `unitPrices`, `iva`, `retentionIva` o `retentionIsr`, responde `400`.
- Los totales de la orden son los montos finales que aprobó Suficiencia; los importes de los renglones deben sumar el subtotal aprobado (`400 PurchaseOrderValidationError` si no, o si falta un precio).

**Base de datos:** sin cambios.

**Qué hacer en el front (`sigmas`):**
- En Recursos Materiales, para Mostrador, quitar el formulario de proveedor e importe y usar "Registrar proveedor y monto final" con el mismo diálogo de Invitación y Licitación (proveedor, subtotal e IVA), sin pedir Anexo Técnico.
- Quitar `saveCounterPurchase` y tratar Mostrador como modalidad de registro final en las vistas del solicitante (página 1 y reverso en `FINALIZADA`).
- En el diálogo de la orden de compra, quitar `priceSource`, la captura de precios y de impuestos; usar `lines[].unitPrice` y mandar solo `deliveryAddress` y, si hace falta, `deliveryDate`.

---

## ✅ Anexo Técnico para solicitudes con múltiples componentes

**Por qué:** antes se bloqueaba el Anexo Técnico cuando una solicitud tenía más de 1 fila de distribución presupuestal (`request_components`). Ahora se permite asignando manualmente cada partida (`product_items`) a su componente/distribución correspondiente (ver `BUSINESS_RULES.md`, regla `AT-09` y `AT-13`).

### Qué cambia

- **Base de datos (`technical_annex_items`):** nueva columna `request_component_id CHAR(36) NOT NULL` con llave foránea a `request_components(id)`. Hay que bajar y volver a subir la base y recargar `db/inserts.sql`.
- **Se elimina `409 TechnicalAnnexMultipleComponentsError`:** `POST` y `PUT /api/v1/technical-annexes` ya no rechazan solicitudes con más de 1 fila en `request.components`.
- **Body de `POST` y `PUT /api/v1/technical-annexes`:** se agrega el arreglo opcional `itemAssignments`:
  ```json
  {
    "itemAssignments": [
      {
        "productItemId": "uuid",
        "requestComponentId": "uuid"
      }
    ]
  }
  ```
  - Si la solicitud tiene **1 sola distribución** y no se envía `itemAssignments`, el backend asigna todas las partidas a esa única distribución.
  - Si tiene **más de 1 distribución**, `itemAssignments` es obligatorio (`400 TechnicalAnnexValidationError` si falta alguna partida, hay duplicados, alguna distribución no pertenece a la solicitud, alguna distribución queda sin partidas o hay más distribuciones que partidas).
- **`GET /api/v1/technical-annexes/:id`:**
  - Cada elemento de `items[]` ahora incluye `requestComponentId`.
  - `previewRows[]` (y el Excel `.xlsx`) se construyen tomando los datos presupuestales de la distribución asignada a cada partida y se ordenan por `componentCode` → `activityCode` → `fundingSource.code` → `product_items.position`.

**Qué hacer en el front (`sigmas`):**
- Quitar el bloqueo de "Anexo técnico no disponible" para solicitudes multi-componente (solo bloquear cuando `request.components.length > request.productItems.length`).
- En `TechnicalAnnexPage` y `TechnicalAnnexItemsTable`, cuando `request.components.length > 1`, mostrar un selector por partida para elegir su `requestComponentId`, validar que todas las partidas estén asignadas y todas las distribuciones tengan al menos una partida, y enviar `itemAssignments` en `POST` y `PUT`.

---

## ✅ Folio por año con 3 dígitos

**Por qué:** en la revisión de funcionamiento (20-dic) se pidió que el folio empiece en `001`, llegue hasta 4 dígitos y se reinicie cada año, como en los formatos en papel.

### Qué cambia

- **Base de datos (`purchase_requests`):** se elimina la secuencia `purchase_request_number_seq`. Nueva columna `request_year`; el `request_number` es el siguiente del año al crear la solicitud. Las llaves únicas pasan a ser `(request_year, request_number, segment_number)` y `(request_year, folio)`. Hay que bajar y volver a subir la base y recargar `db/inserts.sql`.
- **`folio`:** `001`, `002`, …, `999`, `1000`; los subfolios quedan como `001-1`. No incluye el año: dos años distintos pueden tener el mismo folio.
- **`requestNumber`:** sigue siendo el número sin ceros (`1`); para mostrar el folio de la solicitud original usa la parte de `folio` antes del guion.
- **Listados:** se ordenan por año y luego por número.
- **Reporte RAAS:** las columnas FOLIO (O) y NÚMERO DE ADJUDICACIÓN (AH) se escriben como texto para conservar los ceros.

**Qué hacer en el front (`sigmas`):** mostrar el folio original con la parte de `folio` antes del guion en lugar de `requestNumber`.

---

## ✅ Dinero con 4 decimales

**Por qué:** regla general de la revisión de funcionamiento (20-dic): todo lo que tiene que ver con dinero lleva hasta 4 decimales.

### Qué cambia

- **Base de datos:** todas las columnas de dinero pasan de `DECIMAL(12,2)` a `DECIMAL(14,4)` (conservan 10 enteros). Hay que bajar y volver a subir la base y recargar `db/inserts.sql`.
- **Validación (`400`):** los importes de `POST`/`PUT /api/v1/purchase-requests` (`requestComponents.estimatedAmount`, `productItems.estimatedAmount`), `send-to-sufficiency` y `register-final` (`finalAmount`, `finalSubtotal`, `finalIva`), `POST`/`PUT /api/v1/comparative-charts` (`unitCost`, `iva`, `retentionIva`, `retentionIsr`) y los importes del RAAS aceptan hasta 4 decimales. El mensaje dice "máximo 4 decimales".
- **Mínimos:** `productItems.estimatedAmount` y `finalSubtotal` ahora aceptan desde `0.0001`.
- **Precio unitario máximo:** `$999,999.9999` (`MAX_UNIT_PRICE`).
- **Sin cambio:** `productItems.quantity` (2 decimales, hasta `99,999.99`) y la penalización en porcentaje del RAAS (2 decimales).
- **Redondeo:** todos los cálculos (línea, subtotal, total, reparto Federal/Fiscal del RAAS) redondean a 4 decimales. Los cuadres ya no tienen tolerancia de `$0.01`: la suma de filas contra productos y el reparto de montos finales por actividad deben coincidir exacto a 4 decimales.
- **Textos y Excel:** los mensajes y los Excel muestran al menos 2 decimales y hasta 4 solo si el importe los trae. La cantidad con letra sigue en centavos (`20/100 M.N.`).

**Qué hacer en el front (`sigmas`):** dejar capturar hasta 4 decimales en todos los importes, redondear a 4 y mostrar el dinero con 2 a 4 decimales.

---

## ✅ Cuadro Comparativo con 1 a 3 proveedores

**Por qué:** en la revisión de funcionamiento (20-dic) se pidió que el Cuadro Comparativo acepte desde 1 proveedor y hasta 3, en lugar de exigir siempre 3.

### Qué cambia

- **`POST`/`PUT /api/v1/comparative-charts`:** `columns` acepta de 1 a 3 proveedores (`CHART_MIN_PROVIDERS`, `CHART_MAX_PROVIDERS`). Fuera de ese rango responde `400` con `"Debe incluir de 1 a 3 proveedores."`. Si se repite un proveedor responde `400` con `"Los proveedores del cuadro deben ser distintos."`.
- **Posición:** cada proveedor toma la posición de su lugar en `columns` (1, 2 y 3), igual que antes.
- **Ganador:** sale del puntaje más alto entre los proveedores capturados. Con 1 proveedor, ese es el adjudicado.
- **Excel del Cuadro:** siempre lleva los 3 lugares con sus encabezados, líneas y renglones de totales; los que no tienen proveedor quedan en blanco. En el RAAS, las columnas de esos lugares quedan vacías.
- **Sin cambio en la base de datos.**

**Qué hacer en el front (`sigmas`):** dejar guardar el cuadro con 1, 2 o 3 proveedores, mandar en `columns` solo los lugares que tienen proveedor y permitir quitar un proveedor ya elegido.

---

## ✅ RAAS: subtotal del pago, cuenta del ITSOEH y casillas de presupuesto

**Por qué:** en la revisión de funcionamiento (20-dic) se pidió quitar del RAAS las columnas "Completo" y "Fecha de entrega a Planeación". También se pidió agregar el subtotal al pago y llenar solo el monto del pago. La cuenta bancaria debe ser la del ITSOEH y no la del proveedor. Comprometido, Devengado y Pagado pasan a ser casillas.

### Qué cambia

- **Base de datos (`raas_entries`):**
  - Se quitan `completion_status`, `planning_delivery_date` y `payment_amount`.
  - Se agrega `institute_bank_account`.
  - `committed_amount`, `accrued_amount` y `paid_amount` pasan a `committed`, `accrued` y `paid` (`BOOLEAN`, por omisión `FALSE`).
  - Hay que bajar y volver a subir la base y recargar `db/inserts.sql`.
- **`PUT .../resources/:id/raas-entry` y `entry` de `GET .../resources/raas`:** son 32 campos.
  - Se quitan `completionStatus`, `planningDeliveryDate` y `paymentAmount`. Si llegan, responde `400` con `El campo '...' no pertenece al RAAS.`.
  - Nuevo `instituteBankAccount`: texto libre de hasta 255 caracteres, con la etiqueta "Cuenta bancaria del ITSOEH".
  - `committedAmount`, `accruedAmount` y `paidAmount` pasan a `committed`, `accrued` y `paid`. Son `true` o `false`; ausente o `null` es `false`. Otro valor responde `400` con `Comprometido debe ser verdadero o falso.`.
  ```json
  {
    "budgetBranch": "11", "budgetUnit": null, "budgetCategory": null, "expenseObject": null, "budgetProject": null,
    "authorizationLetterNumber": null, "contractNumber": "C-12/2026", "contractDate": "2026-02-28",
    "validityStartDate": null, "validityEndDate": null, "legalRepresentative": null,
    "paymentMethod": "PPD", "invoiceDate": null, "invoiceFolio": null, "invoiceNumber": null,
    "invoiceFiscalFolio": null, "financialResourcesDeliveryDate": null, "contractSigningDate": null,
    "contractExpirationDate": null, "goodsDeliveryDate": null, "advanceAmount": 1500.1,
    "paymentPolicy": null, "paymentDate": null, "instituteBankAccount": "0123456789",
    "penaltyPercentage": 12.5, "penaltyAmount": null, "advanceGuaranteeAmount": null,
    "hiddenDefectsGuaranteeAmount": null, "performanceGuaranteeAmount": null,
    "committed": true, "accrued": false, "paid": false
  }
  ```
- **`pendingEntryFields`:** cuenta solo los 29 campos que no son casilla. Una casilla sin marcar significa "aún no" y no cuenta como faltante.
- **Filas de `GET .../resources/raas`:**
  - Nuevo `paymentSubtotal`: el subtotal final, en `null` mientras no haya monto final.
  - `contractedProvider` ya no trae `clabe`.
- **Excel y vista previa:** ahora son 81 columnas (A a CC).
  - Se quitan `AN` (Completo) y `BA` (Fecha de entrega a Planeación), y las demás columnas se recorren.
  - PAGO queda como `BD` Póliza, `BE` **SUBTOTAL** (subtotal final), `BF` MONTO (total final, automático) y `BG` FECHA.
  - `BH` CUENTA BANCARIA es la cuenta del ITSOEH capturada.
  - `BN`, `BO` y `BP` (Comprometido, Devengado y Pagado) llevan `√` si la casilla está marcada y quedan en blanco si no.
  - Las letras de cada columna están en `BUSINESS_RULES.md`, secciones 17.3 y 17.4.

**Qué hacer en el front (`sigmas`):**
- Quitar del panel "Agregar información" Completo, Fecha de entrega a Planeación y Monto del pago.
- Agregar "Cuenta bancaria del ITSOEH" como texto.
- Mostrar Comprometido, Devengado y Pagado como casillas que mandan `true` o `false`.
- Actualizar los textos de 34 a 32 campos.
## ✅ Anexo Técnico: Subtotal, IVA, Total, filtro por periodo e impresión consolidada

**Por qué:** los campos 15 (`Subtotal`), 16 (`IVA`) y 17 (`Total`) del formato oficial ahora se capturan a nivel documento, se guardan en `technical_annexes` y se imprimen debajo de la tabla en el Excel. Además, la bandeja filtra por periodo/trimestre usando la fecha de la solicitud original y permite seleccionar varios anexos para previsualizar y descargar un Excel consolidado (ver `BUSINESS_RULES.md`, reglas `AT-16`, `AT-18`, `AT-19`, `AT-20`).

### Qué cambia

- **Base de datos (`technical_annexes`):** nuevas columnas `subtotal`, `iva` y `total` (`DECIMAL(12,2) NOT NULL DEFAULT 0.00`, `CHECK >= 0`). Hay que bajar y volver a subir la base y recargar `db/inserts.sql`.
- **`POST` y `PUT /api/v1/technical-annexes`:**
  - Aceptan `subtotal` e `iva` opcionales (`>= 0`, máximo 2 decimales). Si se omiten, se guardan como `0`.
  - El backend calcula `total = roundMoney(subtotal + iva)`.
- **`GET /api/v1/technical-annexes`:**
  - Nuevos query params opcionales `startDate` y `endDate` (`YYYY-MM-DD`, ambos juntos). Filtran por `COALESCE(parent.created_at, pr.created_at)` (fecha de la solicitud original, igual que el Reporte RAAS). También aplican a `summary`. Si el periodo es inválido o incompleto, responde `400 TechnicalAnnexValidationError` (a diferencia de RAAS y Evaluación a Proveedores, que responden `InvalidReportPeriodError`).
  - Cada item de `data[]` incluye `subtotal`, `iva` y `total`.
- **`GET /api/v1/technical-annexes/:id` y `GET /api/v1/technical-annexes/:id/xlsx`:**
  - El detalle incluye `subtotal`, `iva` y `total`.
  - El Excel individual imprime los 3 renglones `SUBTOTAL`, `IVA` y `TOTAL` debajo de la tabla (etiqueta en `P.U.`, monto en `IMPORTE`).
- **Nuevos endpoints exclusivos de `recursos_materiales`:**
  - `POST /api/v1/technical-annexes/consolidated-preview`: body `{ "ids": ["uuid", ...] }`. Devuelve `{ ids, folios, previewRows, subtotal, iva, total }` con los anexos ordenados de forma descendente (`request_number DESC, segment_number DESC`), manteniendo el orden interno de cada anexo y sumando sus `subtotal`, `iva` y `total`.
  - `POST /api/v1/technical-annexes/consolidated-xlsx`: mismo body `{ "ids": ["uuid", ...] }`. Descarga `anexo-tecnico-consolidado.xlsx` con las filas concatenadas y los 3 totales sumados debajo de la tabla.

**Qué hacer en el front (`sigmas`):**
- Actualizar esquemas Zod de `technicalAnnexesService.js` con `subtotal`, `iva` y `total`, enviar `startDate`/`endDate` en `listTechnicalAnnexes` y consumir `consolidated-preview` y `consolidated-xlsx`.
- En `TechnicalAnnexPage.jsx`, capturar `Subtotal (sin IVA)` (precargado con `request.totalAmountEstimated`) e `IVA` junto con los demás campos del bloque 2, mostrando `Total` calculado en automático.
- En `TechnicalAnnexExcelPreviewDialog.jsx` (y `TechnicalAnnexReviewDialog.jsx`), mostrar `SUBTOTAL`, `IVA` y `TOTAL` debajo de la tabla y soportar la vista previa/descarga consolidada.
- En `TechnicalAnnexesInbox.jsx`, agregar `ReportPeriodPicker` (con opción para limpiar) y el botón `"Imprimir"` con checkboxes para seleccionar anexos, previsualizar y descargar el Excel consolidado.

---

## ✅ Anexo Técnico: subtotal obligatorio y 4 decimales

**Por qué:** el Anexo Técnico se había quedado con 2 decimales, contra la regla general de 4 decimales en todo el dinero (20-dic). Además, Levy decidió que el subtotal del Anexo sea obligatorio (21-dic). Ver `BUSINESS_RULES.md`, regla `AT-16`.

### Qué cambia

- **Base de datos (`technical_annexes`):** `subtotal`, `iva` y `total` pasan de `DECIMAL(12,2)` a `DECIMAL(14,4)`. Hay que bajar y volver a subir la base y recargar `db/inserts.sql`.
- **`POST` y `PUT /api/v1/technical-annexes`:**
  - `subtotal` es obligatorio y mayor a 0. Si falta o es 0, responde `400` ("subtotal debe ser mayor a 0.").
  - `subtotal` e `iva` aceptan hasta 4 decimales (mensaje "máximo 4 decimales").
  - `iva` sigue opcional: si se omite se guarda como `0`.
  - El backend calcula `total = roundMoney(subtotal + iva)` a 4 decimales.

**Qué hacer en el front (`sigmas`):**
- En `TechnicalAnnexPage.jsx`, marcar el subtotal como obligatorio, dejar capturar hasta 4 decimales y no precargar el IVA con `0.00`.

---

## ✅ Segmentación con documentos del estudio guardados (21-dic)

**Por qué:** Recursos Materiales necesita poder segmentar una solicitud en `EN_REVISION_RECURSOS` aunque ya tenga un Anexo Técnico o un Cuadro Comparativo guardado, sin perder el trabajo capturado (`BUSINESS_RULES.md`, secciones 5.3, `CC-32` y `AT-08`).

### Qué cambia

- **`POST /api/v1/purchase-requests/resources/:id/segment`:**
  - Ya no responde `409 ComparativeChartLocksRequestError` ni `409 TechnicalAnnexLocksRequestError`.
  - **Body nuevo (opcional con 1 sola distribución, obligatorio con 2+):**
    - `originalComponents`: `{ requestComponentId, estimatedAmount? }[]` (distribuciones que conserva la solicitud original; mínimo 1).
    - `derivedComponents`: `{ requestComponentId, estimatedAmount? }[]` (distribuciones que lleva el subfolio; mínimo 1; pueden repetirse entre ambos folios).
    - Si un folio queda con 1 distribución, `estimatedAmount` se calcula automáticamente con el total estimado de sus productos (si se envía, debe coincidir exacto a 4 decimales). Si queda con 2+, `estimatedAmount` es obligatorio, `> 0`, máximo 4 decimales y debe cuadrar exacto contra los productos de ese folio.
  - **Anexo Técnico:** si existe en la solicitud original, **se conserva intacto** con todas sus partidas y totales, y el subfolio nace **sin** anexo propio. Toda distribución con partidas en el anexo debe conservarse en al menos uno de los dos folios (si se retira de la original, su referencia se remapea al subfolio). En `GET /api/v1/technical-annexes/:id` y en los Excel (individual y consolidado), toda partida movida a un subfolio muestra ` (<subfolio>)` al final de `previewRows[].technicalSpecifications` (columna 8).
  - **Cuadro Comparativo:** si existe, se copia cabecera, columnas y evaluaciones al subfolio y se mueven las cotizaciones de los productos movidos. En ambos cuadros se recalcula `subtotal` por proveedor con sus partidas, dejando `iva = 0`, `retentionIva = 0`, `retentionIsr = 0` y `total = subtotal`.
- **`PATCH /api/v1/purchase-requests/resources/:id/purchase-type`:**
  - En `EN_REVISION_RECURSOS` sigue bloqueado mientras exista un Cuadro Comparativo o Anexo Técnico guardado. Los mensajes de error ahora solo mencionan el cambio de modalidad:
    - `409 ComparativeChartLocksRequestError`: `"No puedes cambiar la modalidad mientras exista un cuadro comparativo guardado. Elimínalo primero."`
    - `409 TechnicalAnnexLocksRequestError`: `"No puedes cambiar la modalidad mientras exista un anexo técnico guardado. Elimínalo primero."`
  - En `AUTORIZA_SUFICIENCIA` (clasificación inicial, incluidos subfolios nacidos con documentos divididos) **no** se bloquea: elimina automáticamente el Cuadro Comparativo si la modalidad no es `COMPRA_ADJ_DIRECTA` y el Anexo Técnico si la modalidad no es `COMPRA_INVITACION` ni `COMPRA_LICITACION` (incluyendo `COMPRA_ADJ_DIRECTA` desde el 22-dic).

**Qué hacer en el front (`sigmas`):**
- En `SegmentRequestSheet.jsx`, cuando la solicitud tenga 2+ distribuciones, permitir elegir las distribuciones de la solicitud original y del subfolio (mínimo 1 por folio) y repartir `estimatedAmount` cuando un folio tenga 2+ distribuciones, enviando `originalComponents` y `derivedComponents`.
- Actualizar el aviso del Anexo Técnico en `SegmentRequestSheet.jsx` (el anexo original conserva todas sus partidas marcando las movidas con `(<subfolio>)` en Especificaciones técnicas; el subfolio nace sin anexo propio).
- Actualizar el texto de bloqueo en `ResourcesWorkflowSection.jsx` para mencionar solo el cambio de modalidad.

---

## ✅ Servicios Administrativos en todas las modalidades y cierre de registro final (21-dic)

**Por qué:** Servicios Administrativos ahora revisa y finaliza las 4 modalidades de compra, no solo Adjudicación directa (`BUSINESS_RULES.md`, secciones 5, 6, 11.5 y 14).

### Qué cambia

- **`POST /api/v1/purchase-requests/resources/:id/register-final`:**
  - En `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` y `COMPRA_LICITACION`, ahora transiciona `EN_REVISION_RECURSOS` → **`APRUEBA_SUFICIENCIA`** (antes iba directo a `FINALIZADA`).
- **`GET /api/v1/purchase-requests/review`, `/summary` y `/:id`:**
  - Ya no excluye `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` ni `COMPRA_LICITACION`. Servicios Administrativos ve las **4 modalidades** en `APRUEBA_SUFICIENCIA`, `AUTORIZA_ORDEN_COMPRA` y `FINALIZADA`.
- **`POST /api/v1/purchase-requests/review/:id/authorize-purchase-order`:**
  - Solo aplica a `COMPRA_ADJ_DIRECTA`. En Mostrador, Invitación o Licitación responde **`409 InvalidPurchaseTypeForActionError`**.
- **`POST /api/v1/purchase-requests/review/:id/finalize`:**
  - En `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` y `COMPRA_LICITACION`, finaliza directamente desde `APRUEBA_SUFICIENCIA` → `FINALIZADA` sin exigir orden de compra.
  - En `COMPRA_ADJ_DIRECTA`, mantiene la validación de estado `AUTORIZA_ORDEN_COMPRA` y existencia de orden de compra.
- **`GET /api/v1/purchase-requests/review/:id/reverse` y `GET /api/v1/purchase-requests/mine/:id/reverse`:**
  - En Mostrador, Invitación y Licitación, Servicios Administrativos puede consultar el reverso desde `APRUEBA_SUFICIENCIA` (y `FINALIZADA`).
  - El solicitante (`mine`) sigue consultando y descargando el reverso hasta `FINALIZADA` (`409 RequestDocumentNotAvailableError` con `"El reverso está disponible cuando Servicios Administrativos finaliza la solicitud."`).
- **Base de datos:** sin cambios.

**Qué hacer en el front (`sigmas`):**
- En `PurchaseRequestDetail.jsx` (`reviewCard`), para Mostrador, Invitación y Licitación en `APRUEBA_SUFICIENCIA`, mostrar el botón **Finalizar solicitud** (llamando `finalizeAsReview`) en lugar de **Autorizar orden de compra**, y ajustar el mensaje de cierre.
- En `ReviewDocuments.jsx`, ocultar **Ver orden de compra** y el aviso de espera de orden para Mostrador, Invitación y Licitación, y habilitar **Ver reverso** desde `APRUEBA_SUFICIENCIA` y `FINALIZADA`.
- En `ResourcesWorkflowSection.jsx` y `SendToSufficiencyDialog.jsx`, actualizar los textos de Mostrador, Invitación y Licitación para indicar que la solicitud pasa a Servicios Administrativos para su finalización.

---

## ✅ Panel principal de RMyS: sin clasificar y en revisión (21-dic)

**Por qué:** el Panel principal de Recursos Materiales ahora muestra tanto las solicitudes sin clasificar como las que están activas en revisión (sin finalizadas ni rechazadas), priorizando las sin clasificar primero; el histórico completo queda en **Historial** (antes "Consulta por estado").

### Qué cambia

- **`GET /api/v1/purchase-requests/resources`:**
  - Nuevo query param opcional `excludeFinalized=true`: excluye solicitudes en estado `FINALIZADA`.
  - Nuevo query param opcional `prioritizeUnclassified=true`: ordena primero las solicitudes en `AUTORIZA_SUFICIENCIA` con `purchase_type IS NULL`, y luego por año/folio descendente y subfolio ascendente.
  - Ambos parámetros solo aplican a la bandeja `resources`.
- **Sin cambios en la base de datos ni en la respuesta.**

**Qué hacer en el front (`sigmas`):**
- En `purchaseRequestViews.js`, usar `excludeRejected: true`, `excludeFinalized: true` y `prioritizeUnclassified: true` en el Panel principal de `resources` (en lugar de `unclassified: true`).
- Renombrar `"Consulta por estado"` a `"Historial"` en el menú y el título de `PATHS.HISTORIAL`.

---

## ✅ Prioridad de pendientes en Líder de actividad y Suficiencia (21-dic)

- `GET /api/v1/purchase-requests/leader` y `GET /api/v1/purchase-requests/sufficiency` ahora ordenan primero las solicitudes en etapa `por_validar` ("Te toca decidir") y luego por año/folio descendente y subfolio ascendente.
- Sin cambios en query params, respuesta ni frontend.

---

## ✅ Anexo Técnico: dividir partidas entre múltiples distribuciones (21-dic)

**Por qué:** una solicitud (original o segmentada) con más distribuciones que partidas no podía generar el Anexo Técnico por el bloqueo `distributionRowIds.length > productItems.length`. Ahora una partida puede desglosarse en una fila por distribución (`BUSINESS_RULES.md`, reglas `AT-09` y `AT-15`).

### Qué cambia

- **Base de datos (`technical_annex_items`):** la llave única `uq_tai_annex_product (technical_annex_id, product_item_id)` cambia a `uq_tai_annex_product_component (technical_annex_id, product_item_id, request_component_id)`. **Requiere recrear la base de datos local y volver a cargar `db/inserts.sql`.**
- **`POST` y `PUT /api/v1/technical-annexes`:**
  - Se elimina el rechazo cuando `components.length > productItems.length`.
  - Cada elemento de `itemAssignments[]` acepta el campo opcional `amount` (`> 0`, máx. 4 decimales).
  - Si un `productItemId` aparece 1 sola vez, `amount` es opcional (si se envía, debe coincidir exacto con `estimatedAmount`).
  - Si un `productItemId` aparece 2+ veces (sin repetir el par `productItemId + requestComponentId`), `amount` es obligatorio en cada fila y la suma debe cuadrar exacto a 4 decimales con `product_items.estimated_amount`.
  - Se mantiene `AT-09`: todas las partidas deben estar cubiertas y cada distribución debe tener al menos 1 fila.
- **`GET /api/v1/technical-annexes/:id` y Excel (`.xlsx`):** `items[]` y `previewRows[]` pueden incluir varias filas para un mismo `productItemId`, conservando `quantity` y `unitPrice` originales y mostrando el `amount` asignado a cada distribución.

**Qué hacer en el front (`sigmas`):**
- Quitar el bloqueo de menos partidas que distribuciones en `ResourcesWorkflowSection.jsx` y `TechnicalAnnexPage.jsx`.
- Permitir dividir una partida entre varias distribuciones en `TechnicalAnnexItemsTable.jsx` y `TechnicalAnnexPage.jsx` capturando el importe por distribución y enviando `amount` en `itemAssignments[]`.

---

## ✅ Anexo Técnico solo en Invitación/Licitación y totales en `PurchaseRequestView` (22-dic)

**Por qué:** el cliente confirmó que el Anexo Técnico no aplica en Adjudicación Directa y que sus montos son independientes de la solicitud y del registro final de proveedor (solo se muestran como referencia visual). Ver `BUSINESS_RULES.md`, secciones 5 y 11 (`AT-01`, `AT-05`).

### Qué cambia

- **`TECHNICAL_ANNEX_PURCHASE_TYPES` (`POST /api/v1/technical-annexes`):** se elimina `COMPRA_ADJ_DIRECTA`. El Anexo Técnico solo se permite en `COMPRA_INVITACION` y `COMPRA_LICITACION` (en cualquier otra modalidad responde `409 TechnicalAnnexRequestInvalidError`).
- **`PurchaseRequestView.technicalAnnex` (todas las bandejas y detalles):** además de `id` y `updatedAt`, ahora incluye:
  ```json
  {
    "id": "uuid",
    "subtotal": 491.3793,
    "iva": 78.6207,
    "total": 570,
    "hasSegmentedItems": false,
    "updatedAt": "2026-12-21T22:37:00.000Z"
  }
  ```
  - `hasSegmentedItems`: `true` si el anexo contiene alguna partida que posteriormente se movió a un subfolio por segmentación.
- **Sin cambios en la base de datos.**

**Qué hacer en el front (`sigmas`):**
- Agregar `subtotal`, `iva`, `total` y `hasSegmentedItems` al esquema `technicalAnnex` en `src/features/solicitudes/schemas/purchaseRequest.js`.
- Quitar `COMPRA_ADJ_DIRECTA` de `TECHNICAL_ANNEX_PURCHASE_TYPES` en `technicalAnnexUtils.js`, ocultar el botón de Anexo Técnico en Adjudicación Directa dentro de `ResourcesWorkflowSection.jsx` y limpiar la lógica de Cuadro Comparativo en `TechnicalAnnexPage.jsx`.
- En la bandeja **Licitaciones e invitaciones** (`PurchaseRequests.jsx` / `purchaseRequestViews.js`), mostrar las 3 columnas: `Importe estimado`, `Anexo técnico` e `Importe final`.
- En `SendToSufficiencyDialog.jsx`, mantener los campos vacíos (sin precargar) y mostrar los montos del Anexo Técnico únicamente como texto de referencia junto a `Total estimado`, advirtiendo si `hasSegmentedItems` es `true`.

---

## ✅ Snapshot de partidas en Anexo Técnico segmentado (22-dic)

**Por qué:** al editar un Anexo Técnico cuya solicitud ya había sido segmentada se perdían las partidas movidas al subfolio (porque `updateWithLock` borra y reinserta solo `product_items` del folio original), y al rechazar y reenviar un subfolio se borraban en cascada sus filas del anexo original por `ON DELETE CASCADE`. Ver `BUSINESS_RULES.md`, sección 5.3 y regla `AT-08`.

### Qué cambia

- **Base de datos (`technical_annex_items`):** **requiere recrear la base de datos local y volver a cargar `db/inserts.sql`.**
  - `product_item_id` y `request_component_id` pasan a `NULL` con **`ON DELETE SET NULL`** (en lugar de `ON DELETE CASCADE`).
  - Nuevas columnas de snapshot: `position`, `budget_item_code`, `quantity`, `measurement_unit_name`, `component_code`, `activity_code`, `administrative_unit_code`, `funding_source_code`, `funding_source_name` y `source_folio` (`NULL` si sigue en el folio original; subfolio ej. `'001-1'` si fue segmentada).
- **`GET /api/v1/technical-annexes/:id`:**
  - Lee directamente del snapshot de `technical_annex_items` (sin `INNER JOIN` obligatorios a `product_items` ni `request_components`).
  - En `items[]`, `productItemId` y `requestComponentId` ahora son `string | null`, y se agregan `componentCode`, `activityCode`, `fundingSourceName` y `sourceFolio` (`string | null`).
- **`PUT /api/v1/technical-annexes/:id`:**
  - Solo reemplaza las filas con `source_folio IS NULL`, conservando intactas las partidas que ya fueron movidas a subfolios.
- **`POST /api/v1/purchase-requests/resources/:id/segment`:**
  - Al mover partidas al subfolio, guarda el subfolio generado en `technical_annex_items.source_folio`.
  - La validación de distribuciones del anexo solo aplica a filas con `source_folio IS NULL AND request_component_id IS NOT NULL`.
- **`PurchaseRequestView.technicalAnnex.hasSegmentedItems`:**
  - Ahora se calcula con `EXISTS (SELECT 1 FROM technical_annex_items tai WHERE tai.technical_annex_id = ta.id AND tai.source_folio IS NOT NULL)`, por lo que sigue siendo `true` aunque el subfolio se rechace y reenvíe.

**Qué hacer en el front (`sigmas`):**
- Actualizar el esquema de `items[]` en `technicalAnnexesService.js` (`productItemId` y `requestComponentId` nullable; agregar `componentCode`, `activityCode`, `fundingSourceName`, `sourceFolio`).
- En `TechnicalAnnexPage.jsx` y `TechnicalAnnexItemsTable.jsx`, mostrar las filas con `sourceFolio !== null` en solo lectura con su etiqueta `(<subfolio>)` tanto al ver como al editar, sin enviarlas en `itemAssignments`.

---

## ✅ Normas ISO en la Solicitud (página 1)

**Por qué:** las normas ISO son parte de la solicitud, pero la página 1 no las imprimía porque el formato oficial no tiene un campo numerado para ellas. Decisión 22-dic: van en un recuadro propio arriba de la justificación.

### Qué cambia

- **`GET /api/v1/purchase-requests/mine/:id/form` y `GET /api/v1/purchase-requests/review/:id/form`:** la respuesta agrega `isos`, un arreglo con los nombres de las normas ISO de la solicitud (por ejemplo, `["ISO 9001:2015 Gestión de la Calidad"]`).
- **`GET /api/v1/purchase-requests/mine/:id/xlsx`:** entre los totales y la justificación se imprime el recuadro `NORMAS ISO:` con una norma por renglón.
- El Excel de la página 1 se ajusta a una sola hoja al imprimir (`fitToHeight = 1`), porque se firma en una hoja y el reverso va atrás.
- Sin cambios en permisos, estados ni errores.

**Qué hacer en el front (`sigmas`):** en la vista previa de la página 1, mostrar el recuadro `NORMAS ISO:` con `isos` (una por renglón) arriba de `JUSTIFICACIÓN:`, y agregar `isos` al esquema de la respuesta.

---

## ✅ `purchaseType` nullable en la bandeja de Cuadros Comparativos

**Por qué:** cuando Recursos Materiales segmenta una solicitud de `COMPRA_ADJ_DIRECTA` que ya tiene Cuadro Comparativo guardado, el subfolio derivado nace en `AUTORIZA_SUFICIENCIA` con `purchase_type = NULL` y conserva una copia dividida del cuadro. Antes de clasificar ese subfolio, `GET /api/v1/comparative-charts` devolvía `purchaseType: null` aunque el tipo TypeScript no lo declaraba, lo que rompía la validación Zod del frontend en toda la bandeja.

### Qué cambia

- **`GET /api/v1/comparative-charts`:** `data[].purchaseType` ahora se tipa y mapea explícitamente como `PurchaseType | null` (es `null` cuando el cuadro corresponde a un subfolio segmentado aún sin clasificar).
- Sin cambios en la base de datos ni en otros endpoints.

**Qué hacer en el front (`sigmas`):** permitir `null` en `summaryItemSchema.purchaseType` (`.nullable()`) y mostrar `"Sin asignar"` en `ComparativeChartsInbox.jsx` cuando sea `null`.

---

## Segmentación de solicitudes con historial y anexo técnico

`POST /api/v1/purchase-requests/resources/:id/segment` conserva el formato de entrada y respuesta. El subfolio hereda solo las aprobaciones de sus distribuciones y la primera autorización de Suficiencia del ciclo vigente. Al volver a segmentar, cada anexo anterior conserva el subfolio que se registró en su primer traslado.

El servidor devuelve `400 InvalidSegmentationError` si una partida que permanece en el folio original pierde alguna de sus distribuciones del anexo. Esto evita que una partida activa dependa de una distribución de otro folio. La operación se revierte completa.

La interfaz debe mostrar el mensaje del servidor y permitir corregir `originalComponents` antes de reintentar. La misma distribución puede estar también en `derivedComponents`.

---

## ✅ Adjudicación directa: envío a Suficiencia con cotización completa y cierre seguro en Revisa

**Por qué:** auditoría del 22-dic (hallazgos 1.2 y 1.5).
- Si el ganador del cuadro dejaba artículos sin cotizar, la solicitud llegaba a Revisa y ya no se podía generar la orden de compra ni finalizar.
- Además, una autorización y una finalización en paralelo podían finalizar una Adjudicación directa sin orden de compra.

### Qué cambia

- **`POST /api/v1/purchase-requests/resources/:id/send-to-sufficiency`** (Adjudicación directa): responde `409 AwardedQuoteIncompleteError` cuando:
  - el proveedor adjudicado no tiene costo en todos los artículos del folio. El mensaje dice cuántos faltan.
  - o su total es `<= $0.00` (por ejemplo, si quedó sin artículos al segmentar).
  - Regla `CC-15a`. Guardar el cuadro sigue permitiendo que el ganador deje artículos sin cotizar (`CC-15`).
- **`POST /api/v1/purchase-requests/review/:id/finalize`:** la existencia de la orden de compra se revisa dentro del bloqueo de la solicitud. Si no existe, sigue respondiendo `409 PurchaseOrderRequiredError`.

**Qué hacer en el front (`sigmas`):** nada obligatorio; el diálogo de envío ya muestra el mensaje del error. Opcional: avisar en el cuadro comparativo cuando el ganador tenga artículos sin cotizar.

---

## ✅ Topes monetarios `DECIMAL(14,4)`, fechas de Cuadro Comparativo y precisión de Anexo Técnico

**Por qué:** auditoría del 22-dic (hallazgos 1.6, 2.10, 2.11, 3.1 y 3.6). Ningún DTO ni input (fuera del RAAS) topaba importes al máximo de `DECIMAL(14,4)`, `chartDate`/`deliveryDate` del Cuadro Comparativo aceptaban fechas imposibles que provocaban `500` en MariaDB, el Anexo Técnico perdía `$0.0001` en divisiones inexactas de una sola fila y `amountInWords` fallaba con medios centavos o montos `>= 1,000,000,000`.

### Qué cambia

- **Tope monetario (`MAX_MONEY_AMOUNT = 9999999999.9999`):** los DTOs y modelos de Solicitudes, Segmentación, Registro Final, Cuadro Comparativo, Anexo Técnico y RAAS rechazan con `400` cualquier importe o total mayor a `$9,999,999,999.9999` (`unitCost` del Cuadro mantiene su tope `MAX_UNIT_PRICE = $999,999.9999`).
- **Cuadro Comparativo (`POST`/`PUT /api/v1/comparative-charts`):** `chartDate` y `deliveryDate` ahora exigen formato exacto `YYYY-MM-DD` y fecha de calendario real (`400` si no cumplen).
- **Anexo Técnico (`AT-15`):** cuando una partida va en una sola fila, `IMPORTE` conserva `product_items.estimated_amount` exacto (ya no `roundMoney(cantidad × P.U.)`).
- **`amountInWords`:** calcula centavos desde unidades enteras (`MONEY_UNITS_PER_PESO`) y soporta montos en miles de millones.
- **Mensajes de error:** se elimina el doble `$$` en los mensajes de Anexo Técnico y Segmentación.
- Sin cambios en la base de datos.

**Qué hacer en el front (`sigmas`):** limitar a 10 enteros (`MONEY_MAX_INTEGER_DIGITS = 10`) los `DecimalInput` monetarios, validar `MAX_MONEY_AMOUNT` en el Anexo Técnico, usar `item.estimatedAmount` en `TechnicalAnnexItemsTable`, agregar `maxLength={2000}` a la justificación en `AwardSummaryCard` y redondear centavos desde `toMoneyUnits` en `amountInWords.js`.

---

## ✅ Privacidad de documentos del estudio, listados y relevo de cuentas

**Por qué:** auditoría del 22-dic (hallazgos 2.6, 2.7, 2.8, 2.12, 2.13 y 3.7).
- Las bandejas del solicitante, del líder y de Suficiencia recibían el Cuadro Comparativo y el Anexo Técnico completos, aunque `CC-03` y `AT-02` solo los permiten a Recursos Materiales y Servicios Administrativos.
- Desactivar a un líder dejaba su actividad o componente apartado, y un relevo podía dejar a alguien activo sin roles o no se podía hacer porque "debía conservar al menos un rol".
- Dos invitaciones al mismo puesto de titular único se aceptaban, y la segunda persona fallaba al registrarse.
- Las bandejas de Cuadro y Anexo mostraban el departamento actual del solicitante, el consolidado del Anexo ignoraba el año e invertía los subfolios, y en las búsquedas `%` y `_` funcionaban como comodines.

### Qué cambia

- **`GET /api/v1/purchase-requests/{mine,leader,sufficiency}` y sus `/:id`:** `comparativeChart` y `technicalAnnex` siempre llegan en `null`. `/resources` y `/review` no cambian.
- **`PATCH /api/v1/users/:id/deactivate`:** responde `409 UserDeactivationBlockedError` ("Primero releva su liderazgo de actividades o componente.") si la cuenta todavía lidera alguna actividad o un componente.
- **Relevos** (`PATCH .../users/activities/:activityId/leader`, `PATCH .../users/components/:componentId/leader` y `PATCH .../users/roles/transfer`): ya no responden "La cuenta del líder actual debe conservar al menos un rol.". Si la persona que sale se queda sin roles, su cuenta queda inactiva (`isActive: false`) en el mismo movimiento.
- **`POST /api/v1/invitations`:** `suficiencia_presupuestal` y `servicios_administrativos` cuentan como ocupados si otra invitación pendiente los trae. Responde `409 InvitationRoleAlreadyOccupiedError` con el mensaje "El rol «…» ya tiene una persona activa asignada o una invitación pendiente.". La revisión se repite dentro de la transacción, con el rol bloqueado, para que dos invitaciones en paralelo no pasen.
- **`GET /api/v1/comparative-charts` y `GET /api/v1/technical-annexes`:** `requester.department` es el departamento con el que se creó la solicitud, igual que en las demás bandejas.
- **`search`** en solicitudes, Cuadros, Anexos y proveedores: `%`, `_` y `\` se buscan como texto.
- **Anexo Técnico consolidado** (vista previa y Excel): mismo orden que las bandejas, año y folio descendentes y subfolios ascendentes (`005`, `005-1`, `005-2`).
- Sin cambios en la base de datos.

**Qué hacer en el front (`sigmas`):** nada obligatorio; los diálogos de usuarios ya muestran el mensaje del error. Opcional: en el relevo, avisar que la cuenta que sale se desactivará si se queda sin roles, y refrescar la lista de usuarios después del relevo.

---

## ✅ Webhook de Clerk, alta desde invitación y segmentación sin tipo de compra (23-dic)

**Por qué:** revisión completa del 23-dic (hallazgos M3, M6 y el mensaje de segmentación).
- Una firma inválida o sin encabezados de Svix respondía `500` con la traza en el log, como si fallara el servidor.
- El webhook tomaba el primer correo de la lista, que no siempre es el principal de la cuenta.
- El alta desde invitación guardaba al usuario y después borraba la invitación en un paso aparte. Si el segundo paso fallaba, la invitación quedaba pendiente y apartaba el puesto de titular único de quien ya se había registrado.
- Segmentar una solicitud que aún no tiene tipo de compra respondía "Transición de estatus no permitida", que no explica qué hacer.

### Qué cambia

- **`POST /api/v1/user/webhook/clerk`:** si la firma no es válida o faltan `svix-id`, `svix-timestamp` o `svix-signature`, responde `400` con el mensaje "Firma del webhook inválida". El correo se toma de `primary_email_address_id`.
- **Alta desde invitación** (webhook y `POST /api/v1/users/me/sync`): el usuario, sus roles, sus actividades y el borrado de la invitación van en la misma transacción. Las respuestas no cambian.
- **`POST /api/v1/purchase-requests/resources/:id/segment`:** si la solicitud no tiene tipo de compra, responde `409 SegmentationRequiresPurchaseTypeError` con el mensaje "Asigna primero el tipo de compra para poder segmentar la solicitud.". Los demás estados siguen respondiendo `409 InvalidStatusTransitionError`.
- Sin cambios en la base de datos.

**Qué hacer en el front (`sigmas`):** nada; el mensaje del error ya se muestra tal cual.

---

## ✅ Vigencia del RAAS y seed que se puede volver a cargar (23-dic)

**Por qué:** revisión completa del 23-dic. La captura del RAAS aceptaba un término de vigencia anterior al inicio, y volver a correr `db/inserts.sql` sobre una base ya cargada tronaba con `Duplicate entry '1000'`.

### Qué cambia

- **`PUT /api/v1/purchase-requests/resources/:id/raas-entry`:** si vienen `validityStartDate` y `validityEndDate` y el término es anterior al inicio, responde `400` con "Término de vigencia no puede ser anterior a Inicio de vigencia." (`RA-14a`). Con una sola fecha no se compara.
- **`db/inserts.sql`:** las unidades administrativas, las fuentes de financiamiento y las partidas usan `ON DUPLICATE KEY UPDATE`, igual que los demás catálogos. Correrlo dos veces deja los mismos conteos. Los proveedores no cambian.
- Sin cambios en el esquema: no hace falta recrear la base.

**Qué hacer en el front (`sigmas`):** nada obligatorio; el mensaje del error ya se muestra. Opcional: validar las dos fechas en el formulario antes de guardar.

---

## ✅ Roles y asignaciones en la metadata de Clerk (23-dic)

**Por qué:** al editar la ficha solo se copiaban a Clerk el nombre, los apellidos, el puesto y el departamento. Los `roleIds`, `activityIds` y `componentId` se quedaban como venían en la invitación, aunque el admin cambiara roles o hiciera un relevo.

### Qué cambia

- **Endpoints que ahora actualizan Clerk:** `PUT` y `DELETE /api/v1/users/:id/roles/:roleCode`, `PATCH /api/v1/users/roles/transfer`, `PATCH /api/v1/users/activities/:activityId/leader` y `PATCH /api/v1/users/components/:componentId/leader`.
- **Qué se copia:** de cada cuenta afectada (en un relevo, la que sale y la que entra), el backend escribe en su `publicMetadata` la ficha (`firstName`, `lastName`, `title`, `departmentId`) y sus asignaciones (`roleIds`, `activityIds` y `componentId`), leídas de la base de datos. `PATCH /api/v1/users/:id/profile` también las envía.
- **Clerk combina la metadata** con la que ya tenía, así que `rol` y las demás claves se conservan. Cuando la cuenta ya no lidera un componente se manda `componentId: null`, que en Clerk borra esa clave.
- **Si Clerk falla**, la operación se queda guardada y la cuenta queda con `profileSyncPending: true`, igual que al editar la ficha. `POST /api/v1/users/:id/profile/sync` la reintenta.
- Si la operación no cambia nada (por ejemplo, asignar un rol que ya tiene), no se llama a Clerk.
- Sin cambios en rutas, bodies, respuestas ni en el esquema de la base.

**Qué hacer en el front (`sigmas`):** nada; la tabla de usuarios ya recarga la lista después de cada cambio y muestra el aviso de sincronización pendiente.

---

## Precio unitario estimado original

Al redondear el importe con cantidades fraccionarias se puede perder parte del precio capturado. Por eso cada producto guarda su propio precio en `product_items.estimated_unit_price`.

- `POST /api/v1/purchase-requests` y `PUT /api/v1/purchase-requests/mine/:id` requieren `productItems[].estimatedUnitPrice` numérico entre `0.0001` y `999999.9999`, con hasta cuatro decimales. La cantidad conserva hasta dos decimales.
- Se responde `400` si falta el precio, está fuera de los límites o el importe enviado no coincide con el producto redondeado a cuatro decimales. Los empates se redondean hacia arriba. Se rechaza también un resultado de cero, como `0.01 × 0.0001`.
- La creación sigue devolviendo el identificador. Las bandejas, el detalle y el reenvío que devuelven `PurchaseRequestView` incluyen `productItems[].estimatedUnitPrice`. La segmentación conserva el precio original.
- El frontend debe enviar el precio capturado al crear y reenviar. Para editar y precargar el Anexo Técnico debe leer el precio recibido. Con `0.25 × 999999.9999`, se guarda el importe `250000` y se mantiene el precio `999999.9999`.
- El Anexo Técnico obtiene el precio desde la solicitud. El Cuadro Comparativo y la Orden de Compra siguen usando cotizaciones.

**Despliegue coordinado.** La migración inicial cambia y el campo es obligatorio. Actualizar base, API y frontend juntos. Reconstruir la base y recargar `db/inserts.sql` elimina los datos existentes y requiere autorización por ambiente.

---

## Importes aprobados en el borrador de la orden

`GET /api/v1/purchase-orders/request/:purchaseRequestId` incluye `draft.lines[].approvedAmount` numérico, tomado de `product_items.final_amount`. El frontend debe usarlo en la vista previa para conservar el redondeo de cotizaciones anteriores. Si falta `unitPrice`, el renglón sigue sin cotización. El cliente no envía importes al generar la orden.

El servidor valida cada renglón con el cálculo actual o el anterior y exige la suma exacta del subtotal aprobado. Una discrepancia devuelve `400`. Sin cambios de esquema ni de órdenes emitidas.

