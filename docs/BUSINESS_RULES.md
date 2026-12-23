# Reglas de negocio: solicitudes de compra (SIGMAS)

Última actualización: 22 de diciembre de 2026

Este documento es la **fuente de verdad** de las reglas de negocio. Si algo del código o de otro documento lo contradice, gana este archivo.

Lo marcado como **🔜 Por definir** todavía no está decidido. No se implementa hasta que se decida y se actualice aquí.

---

## 1. Actores y roles

Los roles viven en la tabla `roles`. El `code` de cada rol es un identificador fijo: **nunca se cambia en la base de datos**. El `name` sí puede cambiar.

| Rol (`code`) | Quién es | ¿Cuántos usuarios? | ¿Usa el sistema? |
|---|---|---|---|
| `solicitante` | Quien crea la solicitud | Sin límite | Sí |
| `lider_actividad` | Responsable de una o varias actividades | Tantos como actividades sin líder | Sí |
| `lider_componente` | Responsable de un componente | Tantos como componentes sin líder | Sí, pero **solo para tracking**: no ve ni decide solicitudes |
| `suficiencia_presupuestal` | Director de Planeación y Vinculación | **Solo 1** | Sí |
| `recursos_materiales` | Área que hace el estudio de mercado | Varios | Sí |
| `servicios_administrativos` | "Revisa". Subdirectora de Servicios Administrativos (revisa el expediente completo y finaliza la solicitud) | **Solo 1** | Sí |
| `super_admin` | Administra usuarios y catálogos | — | Sí, pero **no ve solicitudes** |

Reglas:

- Un usuario puede tener varios roles. Por ejemplo, la misma persona puede ser líder de actividad y "revisa".
- **La fuente de verdad de los roles es la base de datos** (`user_roles`). La metadata de roles en el JWT de Clerk solo la usa el front para mostrar secciones.
  - Cada vez que el admin cambia roles, hace un relevo o reasigna actividades o componente, el backend copia al `publicMetadata` de Clerk los `roleIds`, `activityIds` y `componentId` de cada cuenta afectada, junto con su ficha. Si Clerk falla, el cambio se queda en la base y la cuenta queda con sincronización pendiente para reintentarla.
- En el backend, los `code` de los roles se definen como constantes **en un solo archivo**. No se reparten `Set` de roles por el código.
- Que solo haya 1 usuario de suficiencia y 1 de "revisa" lo controla el backend al dar de alta usuarios. No se usa una columna `max_users`.
  - Al invitar, el puesto cuenta como ocupado si una cuenta activa lo tiene **o si otra invitación pendiente lo trae**. Para invitar a otra persona hay que cancelar primero esa invitación (auditoría 22-dic, hallazgo 2.8).

## 2. Liderazgo

- Una actividad tiene **máximo 1 líder** (`user_activities`).
- Un componente tiene **máximo 1 líder** (`users.component_id`).
- Un usuario puede liderar **varias actividades**, pero **solo 1 componente**.
- El líder de una actividad no depende del líder de su componente. Son asignaciones independientes.
- Para el flujo de solicitudes solo importa el **líder de actividad**.

Garantías en la base de datos:

- `UNIQUE (activity_id)` en `user_activities`.
- `UNIQUE (component_id)` en `users`. Varios `NULL` no chocan.

Relevo y desactivación de cuentas (decisión 22-dic, hallazgo 2.7):

- **El relevo va primero.** No se puede desactivar a alguien que todavía lidera actividades o un componente: primero se releva su liderazgo.
- **Sin roles, la cuenta se desactiva.** Si un relevo (de líder de actividad, de líder de componente o de un puesto de titular único) deja a la persona sin ningún rol, su cuenta se desactiva en el mismo movimiento.
- Si después se reactiva una cuenta que quedó sin roles, vuelve **activa y sin roles** hasta que el super admin le asigne uno (Solicitante o Recursos Materiales).

## 3. Estructura de una solicitud

**Cabecera**

- **Hora institucional**. La API y las sesiones de MariaDB usan la hora de Ciudad de México (`America/Mexico_City`). Esta hora determina el día de la Orden de Compra, los límites de los periodos de RAAS, Anexo Técnico y Evaluación a Proveedores y el cambio de año para los folios.
- **Altas simultáneas**. Al crear una solicitud original, el sistema reserva el turno para asignar el siguiente folio hasta confirmar o revertir el alta completa. El año del folio y la fecha de creación se calculan en el mismo instante. El primer folio del año es `001` incluso cuando llegan varias solicitudes a la vez.
- Folio (`folio`: numérico en la solicitud original, con al menos 3 dígitos (`001`, `002`, …, `999`, `1000`) y `segment_number = 0`; la numeración se reinicia cada año (`request_year`) y el folio se muestra sin el año (decisión 20-dic); al segmentarse en Recursos Materiales genera derivados con `parent_request_id` y subfolio `565-1`, `565-2`, etc.), fecha y área solicitante (el departamento del solicitante).
- Justificación y normas ISO (una o varias).
- `purchase_type` va en `NULL` al crear. Lo define Recursos Materiales al asignar el tipo de compra antes de iniciar el estudio de mercado.
- `awarded_provider_id` va en `NULL` al crear. Lo registra Recursos Materiales al concluir el estudio de mercado: en `COMPRA_ADJ_DIRECTA` desde el Cuadro Comparativo; y en `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` y `COMPRA_LICITACION` directamente al registrar el proveedor y el monto final (`proveedor + subtotal + IVA`, [sección 11.5](#115-registro-final-en-mostrador-invitación-y-licitación-decisión-15-dic-y-18-dic)).

**Filas de distribución** (`request_components`)

Cada fila tiene componente, actividad, fuente de financiamiento ("presupuesto a afectar") e importe estimado.

- La unidad administrativa se obtiene del componente.
- La actividad **tiene que pertenecer** al componente de su fila. Lo garantiza una FK compuesta `(activity_id, component_id) → activities(id, component_id)`.
- Una solicitud puede tener varias actividades, de componentes distintos.
- Se puede repetir componente con otra actividad.
- Se puede repetir la misma actividad con otra fuente de financiamiento.
  - Ejemplo: la actividad 0401 con una fila Estatal y otra Federal.
  - `UNIQUE (purchase_request_id, component_id, activity_id, funding_source_id)`.
- Cada fila guarda a su líder (`leader_id`) en el momento de crear la solicitud. Si después se releva al líder de la actividad, solo sus filas **pendientes** pasan al nuevo. Ver [sección 5.1](#51-aprobación-de-líderes).
- Al crear o reenviar una solicitud, el solicitante puede asignar $0.00 a una actividad. La suma de las distribuciones debe coincidir con el total estimado de los productos. Para segmentar se aplican las reglas de la sección 5.3.

**Productos** (`product_items`)

- Lista general de la solicitud. **No están ligados a ninguna fila ni actividad.**
- Cada producto tiene partida presupuestal, cantidad, unidad de medida, descripción, precio unitario estimado e importe.
- La **partida presupuestal pertenece solo al producto**. No tiene relación con las actividades ni con los líderes.
- Al crear o reenviar la solicitud, se guarda el precio unitario estimado **sin IVA** en `product_items.estimated_unit_price`. El importe (`estimated_amount`) debe coincidir exactamente con `cantidad × precio unitario estimado`, redondeado una sola vez a 4 decimales. Si el resultado queda a mitad de dos valores, se toma el superior. Si queda en cero, se rechaza el renglón.
- Al editar una solicitud rechazada se precarga el precio guardado. Al segmentar se conserva en el folio que recibe el producto. Por ejemplo, con cantidad `0.25` y precio `$10.0001`, el importe es `$2.5000` y se conserva el precio de `$10.0001`.
- En el estudio de mercado con Cuadro Comparativo (`COMPRA_ADJ_DIRECTA`), `final_amount` de cada producto guarda el costo total de la línea **sin IVA** del proveedor adjudicado (`cantidad × costo unitario`), y el IVA más las retenciones (`RET IVA`, `RET ISR`) se registran aparte en el Cuadro Comparativo para determinar `total_amount_final` de la solicitud (ver [sección 10](#10-cuadro-comparativo-adjudicación-directa)). En `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` y `COMPRA_LICITACION` ([sección 11.5](#115-registro-final-en-mostrador-invitación-y-licitación-decisión-15-dic-y-18-dic)), `final_amount` de los productos permanece en `0` y los montos finales se capturan a nivel de solicitud (`final_subtotal`, `final_iva` y `total_amount_final = final_subtotal + final_iva`). Los precios capturados en el Anexo Técnico (ver [sección 11](#11-anexo-técnico-invitación-y-licitación)) nunca sobrescriben los montos finales de la solicitud.
- Los productos conservan **el orden en que el solicitante los capturó**, porque así se imprimen en el formato.

## 4. Creación

- Solo puede crear quien tenga el rol `solicitante`.
- El solicitante (`requested_by`) **se toma del token**: `clerk_id` → `users.id`. El cliente nunca lo envía.
- Se crea directamente en `SOLICITADO`. **No existe borrador.**
- Una solicitud (o subfolio) rechazada antes de `APRUEBA_SUFICIENCIA` (`RECHAZA_LIDER`, `RECHAZA_SUFICIENCIA`, `RECHAZA_RECURSOS` o `RECHAZA_SUFICIENCIA_FINAL`) regresa al solicitante para que vea la justificación, la edite y la reenvíe a `SOLICITADO` conservando su folio/subfolio (ver [sección 5.2](#52-rechazos)). Al reenviarla se aplican las mismas validaciones de creación y cada fila vuelve a tomar al líder activo actual de su actividad.
- Validaciones:
  - Al menos 1 fila de distribución y al menos 1 producto.
  - Cada actividad tiene que tener un líder asignado. Si alguna no lo tiene, la solicitud no se crea.
  - La actividad pertenece al componente de su fila.
  - Suma de importes de las filas = suma de importes de los productos, sin tolerancia: cuadre exacto a 4 decimales (decisión 20-dic).
  - **Dinero con 4 decimales (decisión 20-dic):** todo importe del sistema (precios unitarios, importes, IVA, retenciones, subtotales y totales, en la solicitud, el Cuadro Comparativo, el Anexo Técnico, la Orden de compra y el RAAS) acepta y guarda hasta 4 decimales (`DECIMAL(14,4)`, máximo **`$9,999,999,999.9999`**, constantes `MONEY_DECIMALS` y `MAX_MONEY_AMOUNT` en `src/business/money.ts`). En pantalla y en los Excel se muestran al menos 2 decimales y hasta 4 solo cuando el importe los trae. La cantidad con letra sigue en centavos (`… PESOS 20/100 M.N.`), como el formato oficial. La cantidad de los productos y el porcentaje de penalización conservan 2 decimales.
  - La cantidad de cada producto debe estar entre **`0.01` y `99,999.99`** (5 enteros y 2 decimales; decisión 16-dic; constante `MAX_PRODUCT_QUANTITY` en `src/business/product-item.model.ts`).
  - El precio unitario estimado de cada producto debe estar entre **$0.0001 y $999,999.9999** (hasta 6 enteros y 4 decimales). El mismo máximo aplica al costo unitario del Cuadro Comparativo, de donde la Orden de compra toma sus precios (constante `MAX_UNIT_PRICE` en `src/business/money.ts`).
  - `final_amount` es 0 en filas y productos.
- Al crear, solo se ofrecen las actividades con un **líder activo**, y los componentes que tienen al menos una. Es la misma condición que valida el backend al guardar.
  - El componente se ofrece por sus actividades, no por su líder de componente, que es solo de seguimiento.
  - El solicitante no ve quién es el líder.

## 5. Flujo y estados

### Estados

| Estado | Significado | ¿Terminal? |
|---|---|---|
| `SOLICITADO` | Creada o reenviada tras rechazo; esperando a los líderes | |
| `APRUEBA_LIDER` | Todos los líderes aprobaron; esperando a suficiencia | |
| `RECHAZA_LIDER` | Un líder rechazó (regresa al solicitante para editar y reenviar) | |
| `AUTORIZA_SUFICIENCIA` | Suficiencia autorizó el estimado; esperando a recursos materiales | |
| `RECHAZA_SUFICIENCIA` | Suficiencia rechazó con el monto estimado en primera revisión (regresa al solicitante) | |
| `EN_REVISION_RECURSOS` | Recursos materiales está haciendo el estudio de mercado | |
| `RECHAZA_RECURSOS` | Recursos materiales rechazó antes de enviar a segunda validación (regresa al solicitante) | |
| `PENDIENTE_APROBACION_SUFICIENCIA` | Estudio terminado; suficiencia revisa los montos finales | |
| `APRUEBA_SUFICIENCIA` | Suficiencia aprobó los montos finales (Adjudicación directa) o Recursos Materiales registró el proveedor y el monto final (Mostrador, Invitación y Licitación); pasa a Servicios Administrativos ("Revisa") y ya no se modifica | |
| `AUTORIZA_ORDEN_COMPRA` | Servicios Administrativos autorizó la orden de compra; Recursos Materiales la genera y Revisa revisa la documentación antes de finalizar | |
| `RECHAZA_SUFICIENCIA_FINAL` | Suficiencia rechazó con los montos finales en segunda revisión (regresa al solicitante) | |
| `FINALIZADA` | Servicios Administrativos finalizó la solicitud: **fin exitoso** (habilita al solicitante el reverso) | ✅ |

### Transiciones

```
SOLICITADO ──(todos los líderes aprueban)──▶ APRUEBA_LIDER
SOLICITADO ──(un líder rechaza)──▶ RECHAZA_LIDER
RECHAZA_LIDER ──(solicitante edita y reenvía)──▶ SOLICITADO
APRUEBA_LIDER ──(suficiencia autoriza)──▶ AUTORIZA_SUFICIENCIA
APRUEBA_LIDER ──(suficiencia rechaza)──▶ RECHAZA_SUFICIENCIA
RECHAZA_SUFICIENCIA ──(solicitante edita y reenvía)──▶ SOLICITADO
AUTORIZA_SUFICIENCIA ──(recursos inicia estudio)──▶ EN_REVISION_RECURSOS
AUTORIZA_SUFICIENCIA ──(recursos rechaza)──▶ RECHAZA_RECURSOS
EN_REVISION_RECURSOS ──(adjudicación directa: recursos termina estudio)──▶ PENDIENTE_APROBACION_SUFICIENCIA
EN_REVISION_RECURSOS ──(mostrador, invitación o licitación: recursos registra proveedor y monto final)──▶ APRUEBA_SUFICIENCIA
EN_REVISION_RECURSOS ──(recursos rechaza)──▶ RECHAZA_RECURSOS
RECHAZA_RECURSOS ──(solicitante edita y reenvía)──▶ SOLICITADO
PENDIENTE_APROBACION_SUFICIENCIA ──(suficiencia aprueba)──▶ APRUEBA_SUFICIENCIA
PENDIENTE_APROBACION_SUFICIENCIA ──(suficiencia rechaza)──▶ RECHAZA_SUFICIENCIA_FINAL
RECHAZA_SUFICIENCIA_FINAL ──(solicitante edita y reenvía)──▶ SOLICITADO
APRUEBA_SUFICIENCIA ──(adjudicación directa: servicios administrativos autoriza la orden)──▶ AUTORIZA_ORDEN_COMPRA
APRUEBA_SUFICIENCIA ──(mostrador, invitación o licitación: servicios administrativos finaliza)──▶ FINALIZADA
AUTORIZA_ORDEN_COMPRA ──(RMyS genera la orden; servicios administrativos finaliza)──▶ FINALIZADA
```

Cualquier transición que no esté listada se rechaza (`InvalidStatusTransitionError`).

### Alcance actual

**Definido y en construcción:** de `SOLICITADO` hasta la finalización por Servicios Administrativos (`FINALIZADA`), cubriendo creación, edición/reenvío de rechazos, aprobación de líderes, primera decisión de suficiencia, estudio de mercado en Recursos Materiales (Mostrador, Adjudicación Directa, Invitación y Licitación), segunda validación de suficiencia (solo Adjudicación Directa), cierre en Servicios Administrativos (las 4 modalidades) y descarga/vista previa del reverso de solicitud para el solicitante.

La Orden de compra está documentada en la [sección 15](#15-orden-de-compra). Todos los documentos (Solicitud página 1 y reverso, Cuadro Comparativo, Anexo Técnico, Orden de compra y Reporte de Evaluación a Proveedores) ya se generan en Excel (`.xlsx`) en el servidor ([sección 14.1](#141-documentos-por-rol-decisión-14-dic)).

### Reglas por etapa

**Líderes:** ver [sección 5.1](#51-aprobación-de-líderes).

**Suficiencia, con el monto estimado**

- Autoriza o rechaza.
- Solo rechaza cuando el estimado excede el presupuesto disponible. Es criterio de suficiencia, porque el sistema no conoce el presupuesto.
- Justificación obligatoria al rechazar.

**Recursos materiales (estudio de mercado)**

- Recibe la solicitud sin clasificación (`purchase_type = NULL`) en estado `AUTORIZA_SUFICIENCIA`.
- **Primer paso obligatorio:** Recursos Materiales debe asignar un tipo de compra (`COMPRA_MOSTRADOR`, `COMPRA_ADJ_DIRECTA`, `COMPRA_INVITACION` o `COMPRA_LICITACION`) antes de elaborar documentos o capturar montos finales. Al asignarlo, la solicitud pasa automáticamente a `EN_REVISION_RECURSOS` y entra en la bandeja correspondiente a ese tipo.
- Mientras la solicitud permanezca en `EN_REVISION_RECURSOS`, Recursos Materiales puede cambiar el `purchase_type` (siempre que no tenga un Cuadro Comparativo ni un Anexo Técnico guardado) o segmentarla en subfolios (ver [sección 5.3](#53-segmentación-de-solicitudes)).
- Según el tipo de compra elegido, el flujo en `EN_REVISION_RECURSOS` es:
  - **`COMPRA_MOSTRADOR`:** no lleva Cuadro Comparativo, Anexo Técnico ni orden de compra. Recursos Materiales registra **1 proveedor** (`awarded_provider_id`), **subtotal** (`final_subtotal`) e **IVA** (`final_iva`), y la solicitud pasa a `APRUEBA_SUFICIENCIA` para que Servicios Administrativos la finalice, sin segunda revisión de Suficiencia ni orden de compra, igual que Invitación y Licitación ([sección 11.5](#115-registro-final-en-mostrador-invitación-y-licitación-decisión-15-dic-y-18-dic); decisión 18-dic, actualizada 21-dic).
  - **`COMPRA_ADJ_DIRECTA`:** elabora obligatoriamente el **Cuadro Comparativo** (ver [sección 10](#10-cuadro-comparativo-adjudicación-directa)); no aplica el Anexo Técnico (decisión 22-dic), y luego confirma el envío explícito a segunda revisión de Suficiencia (`PENDIENTE_APROBACION_SUFICIENCIA`).
  - **`COMPRA_INVITACION` y `COMPRA_LICITACION`:** elabora obligatoriamente el **Anexo técnico** (ver [sección 11](#11-anexo-técnico-invitación-y-licitación)); no aplica el Cuadro Comparativo. El procedimiento y el contrato se hacen fuera del sistema. Al terminarlos, Recursos Materiales registra **1 proveedor** (`awarded_provider_id`), **subtotal** (`final_subtotal`) e **IVA** (`final_iva`), y la solicitud pasa a `APRUEBA_SUFICIENCIA` para que Servicios Administrativos la finalice, sin segunda revisión de Suficiencia y sin orden de compra ([sección 11.5](#115-registro-final-en-mostrador-invitación-y-licitación-decisión-15-dic-y-18-dic)).
- Guardar el Cuadro Comparativo o el Anexo Técnico mantiene la solicitud en `EN_REVISION_RECURSOS`, permite **editarlos** o **eliminarlos** mientras siga en ese estado (siempre completos, sin borradores parciales) y habilita la descarga de sus archivos en **Excel (`.xlsx`)** (sin logos, encabezado ni firmas; el archivo deja bloques marcados para que Recursos Materiales los pegue).
- Al confirmar el envío a `PENDIENTE_APROBACION_SUFICIENCIA`, o al registrar el proveedor y el monto final en Invitación y Licitación, tanto el Cuadro Comparativo como el Anexo Técnico quedan en **solo lectura** (editar y eliminar se deshabilitan).
- La **Orden de compra** se habilita únicamente cuando Servicios Administrativos la autoriza (`AUTORIZA_ORDEN_COMPRA`), después de la segunda validación de Suficiencia (decisión 11-dic). Solo aplica a Adjudicación directa: en Mostrador, Invitación y Licitación no hay orden de compra.
- **Rechazo por Recursos Materiales:** puede rechazar la solicitud (`RECHAZA_RECURSOS`) **en cualquier momento antes de enviarla a segunda revisión de Suficiencia o, en Mostrador, Invitación y Licitación, antes de registrar el proveedor y el monto final** (mientras esté en `AUTORIZA_SUFICIENCIA` o `EN_REVISION_RECURSOS`, en cualquiera de las 4 modalidades), exigiendo justificación obligatoria. Si la solicitud tenía un Cuadro Comparativo o un Anexo Técnico guardado, el sistema advierte antes de confirmar y **los elimina al momento del rechazo**, además de limpiar `purchase_type`, `awarded_provider_id` y los montos finales. Una vez enviada a `PENDIENTE_APROBACION_SUFICIENCIA`, Recursos Materiales ya no puede rechazarla.
- **Proveedores:** solo Recursos Materiales puede dar de alta, editar y desactivar proveedores desde su bandeja `"Proveedores"` (ver [sección 13](#13-proveedores-recursos-materiales)).
- ✅ **Orden de compra** en `AUTORIZA_ORDEN_COMPRA`: ver [sección 15](#15-orden-de-compra).
- 🔜 Por definir: registro de impresión y la asignación individual de cada solicitud a una persona.

**Suficiencia, con los montos finales**

- Aprueba (`APRUEBA_SUFICIENCIA`) o rechaza (`RECHAZA_SUFICIENCIA_FINAL`). Ver reglas verificables completas en [sección 12](#12-segunda-validación-de-suficiencia-presupuestal-montos-finales).
- Al aprobar solo confirma (justificación opcional). **Una vez aprobada la segunda revisión (`APRUEBA_SUFICIENCIA`), la solicitud ya no puede modificarse ni devolverse.**
- Al rechazar (`RECHAZA_SUFICIENCIA_FINAL`) exige justificación obligatoria, **elimina al momento** el Cuadro Comparativo y/o Anexo Técnico guardados (limpiando modalidad, proveedor adjudicado y montos finales) y **regresa la solicitud al solicitante** para que la edite y reinicie el flujo desde `SOLICITADO`.
- Si el monto final excede el estimado, el sistema muestra una alerta visual con la diferencia, pero la decisión queda a criterio de Suficiencia (sin bloqueo automático ni consulta a líderes).
- Solo aplica a `COMPRA_ADJ_DIRECTA`, de forma independiente para folios originales y subfolios derivados. Mostrador, Invitación y Licitación no pasan por esta revisión.
- Al aprobar:
  - La solicitud pasa **automáticamente** a Servicios Administrativos ("Revisa", `servicios_administrativos`).
  - Aparece en **Aprobadas** en las bandejas de Suficiencia y Recursos Materiales (aviso en bandeja).
  - **No** genera archivos de documentos todavía (el reverso de la solicitud se habilita en cuanto existe la orden de compra en Adjudicación directa, o al finalizar en Servicios Administrativos en Mostrador, Invitación y Licitación; ver [sección 14.1](#141-documentos-por-rol-decisión-14-dic)).

**Servicios Administrativos ("Revisa")**

- Recibe la solicitud en `APRUEBA_SUFICIENCIA` (bandeja **"Por finalizar"**). Recibe las **4 modalidades** (Adjudicación directa, Mostrador, Invitación y Licitación).
- Ve el detalle completo de la solicitud con sus montos estimados y reales, incluyendo su **Cuadro Comparativo y/o Anexo Técnico en solo lectura** dentro del detalle.
- En **Adjudicación directa** tiene dos acciones (ver [sección 14](#14-servicios-administrativos-revisa-y-reverso-de-solicitud)): **`Autorizar orden de compra`** y, cuando Recursos Materiales ya generó la orden, **`Finalizar`** (la existencia de la orden se revisa dentro del mismo bloqueo de la solicitud, para que una autorización en paralelo no permita finalizar sin orden). En **Mostrador, Invitación y Licitación** no hay orden de compra y solo ejecuta **`Finalizar`** directamente desde `APRUEBA_SUFICIENCIA`. No rechaza ni exige candados extra sobre datos opcionales del proveedor.
- Al finalizar, la solicitud pasa a **`FINALIZADA`** y habilita al solicitante el botón **`Reverso de solicitud`**.

### 5.1 Aprobación de líderes

- Cada fila de distribución tiene `leader_id`, que se guarda al crear la solicitud con el líder de la actividad en ese momento.
- **Relevo de líder** (decisión del equipo; `PATCH /api/v1/users/activities/:activityId/leader`, solo super admin):
  - Las filas **pendientes** de esa actividad, en solicitudes que siguen en `SOLICITADO`, pasan al nuevo líder.
  - Las filas que el líder anterior **ya decidió** conservan su `leader_id`. Así el historial no cambia.
  - No se puede dejar una actividad **sin líder** si tiene filas pendientes: hay que nombrar a otro.
  - El nuevo líder tiene que ser una cuenta activa con el rol `lider_actividad`.
  - Si el líder anterior se queda sin actividades, pierde el rol `lider_actividad`. Si ya no le queda ningún rol, su cuenta se desactiva ([sección 2](#2-liderazgo)).
- Cada fila tiene `leader_status`: `PENDIENTE` → `APROBADO` | `RECHAZADO`.
- **El líder aprueba o rechaza fila por fila**, y solo las filas donde él es el `leader_id`.
- Si **cualquier** fila se rechaza:
  - La solicitud pasa a `RECHAZA_LIDER`.
  - Ningún líder puede volver a decidir.
- Cuando **todas** las filas están aprobadas, la solicitud pasa a `APRUEBA_LIDER`.
- Si el solicitante también es líder de una fila, **la aprueba desde su bandeja de líder** como cualquier otro. No hay aprobación automática.
- Técnico: la decisión y el recálculo del estado de la solicitud van en una transacción con bloqueo de filas. Así dos líderes que aprueban al mismo tiempo no dejan un estado inconsistente.

### 5.2 Rechazos

- **Todo rechazo siempre lleva justificación obligatoria.**
- **Devolución al solicitante:** cualquier solicitud o subfolio rechazado antes de `APRUEBA_SUFICIENCIA` (`RECHAZA_LIDER`, `RECHAZA_SUFICIENCIA`, `RECHAZA_RECURSOS` o `RECHAZA_SUFICIENCIA_FINAL`) **regresa al solicitante**, quien ve la justificación capturada por quien rechazó y puede editar la solicitud y reenviarla.
- **Reinicio del flujo al reenviar:** cuando el solicitante guarda sus cambios y reenvía, la solicitud regresa a `SOLICITADO` conservando su folio (o subfolio) e historial previo, registra el evento `REENVIADO` en el historial, reinicia todas sus filas de distribución a `PENDIENTE` (asignadas al líder activo actual de cada actividad) y recorre de nuevo el flujo completo (`Líderes → 1ª Suficiencia → Recursos Materiales → 2ª Suficiencia`).
- **Limpieza al rechazar en etapas de Recursos o 2ª Suficiencia:** cuando rechaza Recursos Materiales (`RECHAZA_RECURSOS`) o Suficiencia en segunda validación (`RECHAZA_SUFICIENCIA_FINAL`), cualquier Cuadro Comparativo o Anexo Técnico guardado para ese folio se **elimina al momento del rechazo** (mostrando aviso previo cuando rechaza Recursos Materiales) y se limpian `purchase_type`, `awarded_provider_id` y los montos finales (`final_subtotal`, `final_iva`, `final_retention_iva`, `final_retention_isr`, `total_amount_final` y `final_amount` de filas y productos).
- **Límite tras 2ª Suficiencia:** una vez aprobada la segunda validación (`APRUEBA_SUFICIENCIA`), la solicitud ya no se modifica ni regresa al solicitante; únicamente avanza hacia Servicios Administrativos para su finalización (`FINALIZADA`).

### 5.3 Segmentación de solicitudes

Cuando Recursos Materiales detecta durante el estudio de mercado que algunos productos de una solicitud deben adjudicarse mediante otra modalidad de compra, puede segmentarla:

- **Requisito de estado y productos:** Solo aplica cuando la solicitud está en `EN_REVISION_RECURSOS` (ya tiene `purchase_type` asignado) y cuenta con **más de 1 producto** en `product_items`.
- **Selección por renglones completos:** Recursos Materiales selecciona uno o más renglones completos (`product_items`) para separarlos, dejando **al menos 1 producto** en la solicitud original.
- **Creación del subfolio:** Al confirmar, se crea una nueva solicitud derivada vinculada a la original (`parent_request_id`), conservando el `request_number` de la original con un `segment_number` incremental (`565-1`, `565-2`, etc.).
- **Estado y clasificación del derivado**. El subfolio nace en `AUTORIZA_SUFICIENCIA` con `purchase_type = NULL` para que Recursos Materiales lo clasifique. Hereda la primera autorización de Suficiencia y las aprobaciones de líder de las distribuciones que recibe, vinculadas a sus nuevas filas. Solo se heredan aprobaciones del ciclo vigente, posterior al último `REENVIADO` si lo hubo. El folio de origen conserva los eventos de todos los ciclos, aunque al retirar una distribución se elimina el vínculo con ella en su historial.
- **Conservación del Anexo Técnico y división del Cuadro Comparativo (`CC-32`, `AT-08`, decisión 21-dic):** Sí se permite segmentar una solicitud aunque tenga un **Cuadro Comparativo** o un **Anexo Técnico** guardado. Al segmentar:
  - **Anexo Técnico:** la solicitud original **conserva intacto** su Anexo Técnico con todas sus partidas y totales. Cada fila de `technical_annex_items` guarda una **copia congelada (snapshot)** de la partida y su distribución presupuestal (`position`, claves de componente/actividad/unidad/fuente, partida COG, cantidad, unidad y `source_folio`). Al segmentar, las partidas movidas reciben su `source_folio` (ej. `001-1`) y en la vista previa y el Excel (individual y consolidado) muestran `(<subfolio>)` al final de la columna 8 (`Especificaciones técnicas`). Al editar el anexo original, solo se actualizan los datos generales, los totales y las partidas que siguen en el folio original; las partidas con `source_folio` permanecen intactas. Al rechazar y reenviar un subfolio, las referencias `product_item_id` y `request_component_id` pasan a `NULL` (`ON DELETE SET NULL`) sin borrar ni alterar el snapshot del anexo original. El subfolio nace **sin** Anexo Técnico propio; si requiere uno (por ejemplo, al clasificarse en Invitación o Licitación), Recursos Materiales lo genera con las partidas del subfolio.
  - **Cuadro Comparativo:** la solicitud original conserva las cotizaciones restantes y el subfolio recibe un nuevo cuadro con la misma cabecera, columnas y evaluaciones y las cotizaciones de los productos movidos. En ambos cuadros se recalcula por proveedor el `subtotal` con sus partidas, con `iva = 0.00`, `retention_iva = 0.00`, `retention_isr = 0.00` y `total = subtotal`.
  - **Clasificación del subfolio:** si el subfolio nace con un Cuadro Comparativo dividido y en `AUTORIZA_SUFICIENCIA` se le asigna una modalidad distinta de `COMPRA_ADJ_DIRECTA`, el sistema elimina automáticamente ese cuadro incompatible. En cambio, **cambiar de modalidad** en `EN_REVISION_RECURSOS` sigue bloqueado mientras exista un Cuadro Comparativo o Anexo Técnico guardado.
- **Selección y reparto de distribuciones por actividad**. Recursos Materiales elige qué distribuciones (`request_components`) conserva el folio original y cuáles recibe el subfolio. Cada folio debe tener al menos una y pueden compartirlas. Si un folio queda con una sola distribución, su `estimated_amount` se calcula con el total estimado de sus productos. Con dos o más, Recursos Materiales captura cada importe (`> 0`, hasta 4 decimales) y la suma debe coincidir exactamente con el total de los productos de ese folio.
- **Distribuciones del anexo al segmentar**. Cada partida que permanece en el folio original debe conservar allí todas sus distribuciones. Para una partida trasladada, cada distribución debe conservarse en al menos uno de los dos folios. Esto permite cumplir `AT-09` incluso cuando hay menos productos que distribuciones. Solo se marcan las filas activas del anexo del folio que se está segmentando. Si después se divide el subfolio, los anexos anteriores mantienen la referencia al primer traslado.
- **Ciclo de vida independiente ante rechazos:** Cada folio original y cada subfolio derivado (`565`, `565-1`, etc.) sigue su trámite de forma totalmente independiente. Si Recursos Materiales o Suficiencia rechazan un subfolio (o el folio original), solo ese folio regresa al solicitante para corrección (`RECHAZA_RECURSOS` / `RECHAZA_SUFICIENCIA_FINAL` → `SOLICITADO` → Líderes → 1ª Suficiencia → Recursos Materiales), mientras los demás folios no rechazados continúan su ciclo de vida sin interrupciones.
- **Edición de un folio/subfolio segmentado rechazado:** Al editar una solicitud o subfolio derivado que fue rechazado, el solicitante puede modificar todos sus campos y sus montos estimados se toman y cuadran a partir de los productos propios de ese folio/subfolio (`suma(request_components.estimated_amount) = suma(product_items.estimated_amount)` cuadre exacto a 4 decimales).

## 6. Visibilidad

**Cada sección del front tiene su propia ruta.** El backend:

1. Toma al usuario del token.
2. Valida en la base de datos que el usuario **tiene el rol de esa sección** (si no, responde 403).
3. Filtra por usuario o por estado.

El cliente nunca manda parámetros que amplíen lo que puede ver: no hay `scope`, `userId` ni banderas.

| Sección / rol | Qué solicitudes ve | Qué ve dentro de cada una |
|---|---|---|
| Solicitante | Solo las que creó, en cualquier estado | Todo |
| Líder de actividad | Las que tienen al menos una fila con su `leader_id`, en cualquier estado | Cabecera, **solo sus filas** (componente, actividad, unidad administrativa, fuente de financiamiento con sus claves e importe) y **todos** los productos. No ve las filas de otros líderes |
| Suficiencia presupuestal | Desde `APRUEBA_LIDER` en adelante, incluido su histórico | Todo |
| Recursos materiales | Desde `AUTORIZA_SUFICIENCIA` en adelante, incluido su histórico | Todo |
| Revisa (servicios administrativos) | Desde `APRUEBA_SUFICIENCIA` en adelante (`APRUEBA_SUFICIENCIA`, `AUTORIZA_ORDEN_COMPRA` y `FINALIZADA`), en las **4 modalidades** | Todo, incluyendo el Cuadro Comparativo y/o Anexo Técnico en solo lectura dentro del detalle |
| Líder de componente | Ninguna | — |
| Super admin | Ninguna (403) | — |

- Las secciones **no se combinan**. Si un usuario tiene dos roles, usa dos secciones. Si le quitan un rol, pierde esa sección y no hay que cambiar nada más.
- Cada área sigue viendo como histórico las solicitudes que ya le llegaron, aunque después se rechacen.
- Por eso hay dos rechazos de suficiencia. Recursos materiales **no** ve `RECHAZA_SUFICIENCIA`, porque nunca le llegó. **Sí** ve `RECHAZA_RECURSOS` y `RECHAZA_SUFICIENCIA_FINAL`, porque ya habían llegado a su etapa.
- Cuando una solicitud rechazada es editada y reenviada por el solicitante (`→ SOLICITADO`), sale de la pestaña **Rechazadas** y vuelve a aparecer en las bandejas conforme avance en el nuevo ciclo (`SOLICITADO` para Solicitante y Líderes, `APRUEBA_LIDER` para Suficiencia y `AUTORIZA_SUFICIENCIA` para Recursos Materiales).

**Etapas (pestañas de cada bandeja).** Las define el backend **por bandeja**. "Por validar" es **lo que le toca a quien consulta**:

| Bandeja | Por validar ("Por decidir" en el front, salvo para el solicitante) | En proceso | Aprobadas |
|---|---|---|---|
| Solicitante | `SOLICITADO` y **ningún** líder ha decidido | `SOLICITADO` con alguna fila aprobada, más `APRUEBA_LIDER`, `AUTORIZA_SUFICIENCIA`, `EN_REVISION_RECURSOS`, `PENDIENTE_APROBACION_SUFICIENCIA`, `APRUEBA_SUFICIENCIA`, `AUTORIZA_ORDEN_COMPRA` | `FINALIZADA` |
| Líder de actividad | `SOLICITADO` con una **fila suya pendiente** | `SOLICITADO` donde ya decidió todas sus filas, más `APRUEBA_LIDER`, `AUTORIZA_SUFICIENCIA`, `EN_REVISION_RECURSOS`, `PENDIENTE_APROBACION_SUFICIENCIA`, `APRUEBA_SUFICIENCIA`, `AUTORIZA_ORDEN_COMPRA` | `FINALIZADA` |
| Suficiencia | `APRUEBA_LIDER` (1ª revisión) y `PENDIENTE_APROBACION_SUFICIENCIA` (2ª revisión) | `AUTORIZA_SUFICIENCIA`, `EN_REVISION_RECURSOS` | `APRUEBA_SUFICIENCIA`, `AUTORIZA_ORDEN_COMPRA`, `FINALIZADA` |
| Recursos materiales | `AUTORIZA_SUFICIENCIA` (sin clasificar; al elegir tipo pasa a `EN_REVISION_RECURSOS`) y `EN_REVISION_RECURSOS` (estudio en curso en la bandeja de su tipo), y `AUTORIZA_ORDEN_COMPRA` (le toca generar la orden de compra) | `PENDIENTE_APROBACION_SUFICIENCIA` | `APRUEBA_SUFICIENCIA`, `FINALIZADA` |
| Revisa (servicios administrativos) | `APRUEBA_SUFICIENCIA` ("Por finalizar") | `AUTORIZA_ORDEN_COMPRA` | `FINALIZADA` ("Finalizadas") |

- En todas las bandejas: **Rechazadas** = cualquier `RECHAZA_*` visible en esa bandeja (`RECHAZA_LIDER`, `RECHAZA_SUFICIENCIA`, `RECHAZA_RECURSOS`, `RECHAZA_SUFICIENCIA_FINAL`; Servicios Administrativos no tiene rechazos propios ni ve solicitudes rechazadas previas).
- Cuando se agregue un estado nuevo al flujo, hay que asignarlo a una etapa **en cada bandeja que lo vea**, en `INBOX_STAGES` (`purchase-request.stages.ts`).

## 7. Historial y justificaciones

Hay una tabla de historial con **un registro por cada decisión y reenvío**:

- solicitud y fila de distribución (la fila es obligatoria en decisiones de líder y `NULL` en las demás; al editar/reemplazar filas de una solicitud reenviada se conserva el registro histórico dejando `request_component_id = NULL` mediante `ON DELETE SET NULL`)
- estado anterior → estado nuevo
- acción (`decision`: `APROBADO`, `RECHAZADO` o `REENVIADO`)
- quién registró la acción (`user_id`)
- para las capturas físicas: nombre de quien firmó
- justificación, **obligatoria si es rechazo** (opcional/nula al aprobar o reenviar)
- fecha

Los registros del historial **nunca se borran**, incluso cuando el solicitante edita una solicitud rechazada y la reenvía.

**Quién ve el historial:** **todas las bandejas** ven el historial completo de cada solicitud que les toca. Así todos saben quién aprobó o rechazó y por qué.

- Esto incluye al líder: ve también las decisiones de los otros líderes, con su nombre, su actividad y su justificación.
- Lo que el líder **no** ve son los importes de las filas de otros líderes. El historial no incluye importes.

## 8. Notificaciones

- Por ahora, "notificar" significa que **la solicitud aparece en la bandeja** de quien le toca.
- 🔜 Correo u otro canal: más adelante.

## 9. Evidencia: formatos en papel

Fotos del proceso actual en papel. Sirven como referencia de qué datos maneja cada área. Donde no coinciden con este documento, **gana este documento**.

| Imagen | Qué muestra | Qué ya no aplica |
|---|---|---|
| Formato actual, una actividad | **Lo que ve el líder de actividad.** Cabecera con área solicitante, presupuesto a afectar (fuente de financiamiento), componente, actividad y unidad administrativa, cada uno con su clave. Tabla de productos con partida, cantidad, unidad, descripción e importe estimado (**sin IVA**) | El desglose de impuestos escrito a mano al crear la solicitud |
| Formato anterior, varias actividades | El formato completo con todas las firmas: solicita, líder de la actividad, suficiencia presupuestal, revisa, autoriza (Director General) y revisa requisitos fiscales (Recursos Financieros) | En la base de datos cada fila lleva su componente, actividad y fuente individual. Solo al generar/imprimir la Solicitud o el Excel del Cuadro Comparativo, si hay más de una fila se escribe automáticamente `VARIOS` en componente, actividad, fuente de financiamiento y sus claves (sin crear registros ni estados extra); en la Solicitud impresa el firmante del líder muestra el primer registro guardado. También se elimina el cálculo aparte a mano de IVA y retenciones al crear |
| Distribución por actividad | Cómo se reparte el total entre actividades de distintos componentes. Cada bloque lo firma el líder de esa actividad, y cada líder ve **solo su bloque** | La partida de gasto en cada bloque: en el sistema la partida pertenece solo a los productos |
| Una actividad con varias fuentes | La misma actividad (0401) repartida entre dos fuentes de financiamiento (Estatal y Federal). Por eso el `UNIQUE` de las filas incluye `funding_source_id` | La columna de partida |

Referencias adicionales usadas para el Cuadro Comparativo ([sección 10](#10-cuadro-comparativo-adjudicación-directa)):

- **Formato oficial e Instructivo de llenado del Cuadro Comparativo** (ITSOEH / SGI Grupo 4 Multisitios, 24 campos numerados; el sistema genera un archivo **Excel (`.xlsx`)** con los campos 1–20 y sin los campos de firma 21–24; el archivo deja bloques marcados para que Recursos Materiales pegue el encabezado y las firmas).
- **Instructivo de Adjudicaciones Directas** (10 páginas; clasificación de proveedores en pág. 3, criterios de evaluación y mecánica en págs. 4–5 y secuencia de etapas en págs. 6–8).
- Formato oficial, Formato página 2 / reverso, Ejemplo real página 2 e Instructivo de Solicitud de Materiales y/o Servicios (ITSOEH, campos 1–27 en frente y campos 28–30 en reverso; la vista previa del reverso descrita en la [sección 14](#14-servicios-administrativos-revisa-y-reverso-de-solicitud) se basa en estos archivos).
- Formato oficial, Ejemplo real e Instructivo de Orden de Compra (ITSOEH, campos 1–24; referencia para la etapa posterior de Orden de compra).
- **Ejemplos físicos reales del folio `00267`** (Cuadro Comparativo del `17/07/2026` y Solicitud de Materiales y/o Servicios del `01/07/2026` firmados), que confirman la aritmética: subtotal sin IVA (`$10,101.90`) + IVA (`$1,616.30`) − retenciones (`$0.00`) = Total (`$11,718.20`).

Referencias adicionales usadas para el Anexo Técnico ([sección 11](#11-anexo-técnico-invitación-y-licitación)):

- Formato oficial del Anexo Técnico e Instructivo para requisitar el Anexo Técnico (ITSOEH, campos numerados 1–17; en SIGMAS los campos 15–17 de `Subtotal`, `IVA` y `Total` se capturan a nivel documento debajo de la tabla, mientras que los apartados de firmas y la hoja 2 / oficio de solicitud quedan fuera del sistema).
- Ejemplo real de Anexo Técnico (proyecto de investigación en Ingeniería en Sistemas Computacionales), que incorpora la columna 15 `MES DE PROGRAMACIÓN DEL RECURSO` (`ago-26`), mantiene `CLAVE DE PROYECTO` opcional y refleja cómo la redacción libre en especificaciones cubre los requisitos del instructivo. Donde las claves del ejemplo (`PZ03`) o el cálculo de importe difieren del catálogo y reglas de SIGMAS, ganan las claves del catálogo del sistema y la regla `AT-15` (4 decimales; `product_items.estimated_amount` exacto cuando la partida va en una sola fila).

Referencias adicionales usadas para el Reporte de Evaluación a Proveedores ([sección 16](#16-reporte-de-evaluación-a-proveedores)):

- Formato oficial del Reporte de Evaluación a Proveedores e Instructivo del Reporte de Evaluación a Proveedores (ITSOEH / SGI Grupo 4 Multisitios, campos numerados 1–5; en SIGMAS los puntajes de los 5 criterios se toman tal como están guardados en el Cuadro Comparativo en escala `0–9` con total `0–45`, en lugar de `1–2`, y el resultado se clasifica con umbral `>= 6` `CONFIABLE` / `<= 5` `NO CONFIABLE`, sujeto a cambios a último momento).
- Ejemplo real del Reporte de Evaluación a Proveedores, página 1 y página 2 (confirman las 8 columnas de la tabla, el orden alfabético por proveedor y las firmas `ELABORÓ` / `Vo. Bo.`; en SIGMAS no se agregan columnas de `Fecha / No. Solicitud` por ahora y el archivo `.xlsx` omite logos, encabezado institucional y firmas dejando bloques marcados para pegarlos).

## 10. Cuadro comparativo (Adjudicación directa)

### 10.1 Alcance y relación con el flujo

El **Cuadro Comparativo** es el estudio de mercado formal que captura el Departamento de Recursos Materiales y Servicios durante el estado `EN_REVISION_RECURSOS` de forma **obligatoria** en **`COMPRA_ADJ_DIRECTA`** (Adjudicación directa). No aplica en **`COMPRA_MOSTRADOR`**, **`COMPRA_INVITACION`** ni **`COMPRA_LICITACION`**, que solo registran el proveedor y el monto final ([sección 11.5](#115-registro-final-en-mostrador-invitación-y-licitación-decisión-15-dic-y-18-dic)).

- **Clasificación previa:** Recursos Materiales recibe la solicitud sin clasificar (`purchase_type = NULL`) en `AUTORIZA_SUFICIENCIA`; al elegir el tipo de compra, la solicitud pasa automáticamente a `EN_REVISION_RECURSOS` y entra en la bandeja correspondiente a ese tipo. Mientras siga en `EN_REVISION_RECURSOS`, puede cambiar el `purchase_type` (si no tiene un Cuadro Comparativo ni un Anexo Técnico guardado) o segmentarla en subfolios ([sección 5.3](#53-segmentación-de-solicitudes)).
- **Edición y eliminación controlada sin borradores:** La captura se realiza completa en una sola exhibición (no existen borradores parciales). Mientras la solicitud siga en `EN_REVISION_RECURSOS`, se permite **editar** el Cuadro Comparativo (enviándolo completo) o **eliminarlo** (lo cual desbloquea el cambio de modalidad cuando no hay Anexo Técnico guardado; la segmentación sí se permite con el cuadro guardado según `CC-32`).
- **Descarga en Excel (`.xlsx`):** Guardar o actualizar el Cuadro Comparativo **no** cambia el estado de la solicitud ni inicia flujos digitales nuevos; habilita la descarga del archivo **Excel (`.xlsx`)** con cabecera, productos, cotizaciones, totales, criterios de evaluación, proveedor adjudicado, justificación y fecha de entrega, **sin logos, encabezado ni firmas**: el archivo deja bloques marcados para que Recursos Materiales los pegue. Sin fórmulas.
- **Paso a Suficiencia, solo lectura y eliminación al rechazar:** La solicitud avanza a `PENDIENTE_APROBACION_SUFICIENCIA` únicamente cuando Recursos Materiales confirma el envío explícito a la segunda revisión de Suficiencia Presupuestal. A partir de ese momento, el Cuadro Comparativo queda en **solo lectura** (editar y eliminar se deshabilitan). Si la solicitud es rechazada por Recursos Materiales (`RECHAZA_RECURSOS`, previo aviso al usuario) o en segunda validación de Suficiencia (`RECHAZA_SUFICIENCIA_FINAL`), el Cuadro Comparativo guardado se **elimina automáticamente al momento del rechazo**.
- **Fuera del alcance de esta sección** (el Anexo Técnico se documenta en la [sección 11](#11-anexo-técnico-adjudicación-directa-invitación-y-licitación), la administración de proveedores en la [sección 13](#13-proveedores-recursos-materiales), y los demás puntos se documentan aparte más adelante):
  - **Reporte de Evaluación a Proveedores** (a partir de los puntajes guardados en el Cuadro Comparativo para solicitudes finalizadas): ver [sección 16](#16-reporte-de-evaluación-a-proveedores). (La clasificación `Críticos` / `Únicos` / `Menores` queda descartada: no aplica al sistema.)
  - Flujo de **Orden de Compra**: ver [sección 15](#15-orden-de-compra).

### 10.2 Reglas de negocio verificables (EARS)

Leyenda de método de verificación: **T** = Prueba automatizada (`Test`), **A** = Análisis o cálculo (`Analysis`), **I** = Inspección de código/documento (`Inspection`), **D** = Demostración funcional (`Demonstration`).

#### Activación, permisos y ciclo de vida

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `CC-01` | Complejo | Mientras una solicitud esté en estado `EN_REVISION_RECURSOS` y su `purchase_type` sea `COMPRA_ADJ_DIRECTA`, el sistema debe habilitar la captura, edición y eliminación del Cuadro Comparativo, y rechazarlo en cualquier otra modalidad. | `T` | Flujo / Decisión 26-nov / 15-dic |
| `CC-02` | Ubicuo | El sistema no debe aplicar validaciones de umbrales en UMAs para habilitar ni restringir el Cuadro Comparativo. | `I` | Regla 3 |
| `CC-03` | Ubicuo | El sistema debe restringir la captura, edición, eliminación, listado en bandeja, descarga del Excel (`.xlsx`) y envío a Suficiencia del Cuadro Comparativo exclusivamente a usuarios activos con el rol `recursos_materiales`, permitiendo su consulta en solo lectura dentro del detalle de solicitud únicamente a `recursos_materiales` y `servicios_administrativos`. | `T` | Seguridad / Sec. 1, 6 y 14 |
| `CC-04` | Si/entonces | Si se intenta guardar o actualizar un Cuadro Comparativo incompleto (faltan proveedores, cotizaciones válidas, criterios de evaluación o puntaje ganador), entonces el sistema debe rechazar la operación sin persistir un borrador parcial. | `T` | Regla 4 |
| `CC-05` | Complejo | Cada solicitud puede tener como máximo 1 Cuadro Comparativo; mientras la solicitud permanezca en `EN_REVISION_RECURSOS`, el sistema debe permitir editar ese Cuadro Comparativo (enviándolo completo) o eliminarlo; una vez que pase a `PENDIENTE_APROBACION_SUFICIENCIA` o posterior debe mantenerlo en solo lectura rechazando cualquier edición, eliminación o creación adicional por el usuario (eliminándose automáticamente si la solicitud es rechazada en `RECHAZA_RECURSOS` o `RECHAZA_SUFICIENCIA_FINAL`). | `T` | Relación 1:1 / Decisión 26-nov / 10-dic |
| `CC-06` | Cuando | Cuando Recursos Materiales guarda, actualiza o elimina un Cuadro Comparativo, el sistema debe mantener el estado de la solicitud en `EN_REVISION_RECURSOS` sin realizar transición automática. | `T` | Regla 4 |
| `CC-07` | Complejo | Mientras una solicitud en `COMPRA_ADJ_DIRECTA` esté en estado `EN_REVISION_RECURSOS` y cuente con Cuadro Comparativo guardado, cuando Recursos Materiales confirme la acción explícita de enviar a segunda revisión de Suficiencia, el sistema debe cambiar el estado de la solicitud a `PENDIENTE_APROBACION_SUFICIENCIA`, tomando los montos del Cuadro Comparativo. | `T` | Regla 4 / Decisión 7-dic / 15-dic |
| `CC-32` | Si/entonces | Si una solicitud en `EN_REVISION_RECURSOS` cuenta con un Cuadro Comparativo guardado, entonces el sistema debe rechazar el cambio de `purchase_type` hasta que sea eliminado; la **segmentación sí se permite** y divide el cuadro entre la solicitud original y el subfolio (recalculando `subtotal` por proveedor con `iva = 0`, `retention_iva = 0`, `retention_isr = 0` y `total = subtotal`). Si en `AUTORIZA_SUFICIENCIA` se asigna una modalidad distinta de `COMPRA_ADJ_DIRECTA` a un subfolio con cuadro heredado, el sistema elimina ese cuadro automáticamente. | `T` | Decisión 26-nov, actualizada 21-dic |

> **Nota de flujo (clasificación):** La transición de `AUTORIZA_SUFICIENCIA` a `EN_REVISION_RECURSOS` ocurre cuando Recursos Materiales asigna `purchase_type`. Mientras la solicitud continúe en `EN_REVISION_RECURSOS` y no tenga Cuadro Comparativo ni Anexo Técnico guardado, puede cambiar `purchase_type`; la segmentación se permite incluso con documentos del estudio guardados ([sección 5.3](#53-segmentación-de-solicitudes), `CC-32` y `AT-08`).

#### Datos heredados y autoría

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `CC-08` | Ubicuo | El sistema debe tomar automáticamente de la solicitud el folio (`folio`), el área solicitante (`requester.department.name`), los componentes, las actividades y las fuentes de financiamiento sin permitir su modificación en el Cuadro Comparativo; cuando la solicitud tenga más de una fila de distribución, al generar el Excel del Cuadro Comparativo (y al imprimir la Solicitud) la cabecera debe escribir automáticamente `VARIOS` en componente, actividad, fuente de financiamiento y sus respectivas claves, sin guardar registros ni estados adicionales. | `T` | Campos formato 1, 3, 4, 5, 6 / Decisión 25-nov |
| `CC-09` | Ubicuo | El sistema debe listar los artículos del Cuadro Comparativo desde `product_items` respetando su `position` original e incluyendo en `No. artículo` la cantidad por partida (`quantity`), en `Partida COG` el código (`budget_item.code`), en `Unidades` únicamente el nombre de la unidad de medida (`measurement_unit.name`) y en `Descripción` (`description`), siguiendo el formato del ejemplo real `00267`. | `T` | Campos formato 7–10 / Ejemplo `00267` |
| `CC-10` | Cuando | Cuando se guarda o actualiza el Cuadro Comparativo, el sistema debe registrar automáticamente la fecha de elaboración/actualización y el identificador del usuario autenticado que lo capturó. | `T` | Campo formato 2 / Auditoría |

#### Proveedores y cotizaciones

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `CC-11` | Ubicuo | Cada Cuadro Comparativo debe asociar de 1 a 3 proveedores distintos seleccionados del catálogo de proveedores activos del sistema. El Excel siempre lleva los 3 lugares con sus encabezados y líneas; los que no tienen proveedor quedan en blanco. | `T` | Campo formato 11 / Regla 2 / Decisión 20-dic |
| `CC-12` | Si/entonces | Si la captura del Cuadro Comparativo incluye menos de 1 o más de 3 proveedores, repite un mismo proveedor o referencia un proveedor inexistente o inactivo, entonces el sistema debe rechazar el guardado. | `T` | Regla 2 |
| `CC-13` | Ubicuo | Para cada artículo cotizado por un proveedor, el sistema debe exigir un costo unitario sin IVA mayor o igual a `$0.00` y menor o igual a `$999,999.9999` (con precisión de 4 decimales) y calcular automáticamente el costo total de línea como `cantidad × costo_unitario` redondeado a 4 decimales. | `T` | Campo formato 12 / Regla 3 |
| `CC-14` | Donde | Donde un proveedor no cotice un artículo específico, el sistema debe permitir registrarlo como "no cotizado" (costo unitario `NULL`), aportando `$0.00` al importe de ese proveedor. | `T` | Evidencia folio `00267` / Regla 2 |
| `CC-15` | Si/entonces | Si el proveedor ganador (adjudicado) tiene todos los artículos de la solicitud marcados como "no cotizado", entonces el sistema debe rechazar el guardado (los proveedores no ganadores sí pueden dejar todos los artículos sin cotizar). | `T` | Integridad de cotización / Decisión 16-dic |
| `CC-15a` | Si/entonces | Si al enviar a `PENDIENTE_APROBACION_SUFICIENCIA` el proveedor adjudicado no tiene costo en todos los artículos que quedan en el folio, o su total es `<= $0.00`, entonces el sistema debe rechazar el envío (`409`) e indicar cuántos artículos faltan; Recursos Materiales captura los costos en el cuadro o segmenta esos artículos a otro folio. Así la orden de compra siempre se puede generar (incluye el caso de un ganador que queda sin artículos al segmentar). | `T` | Auditoría 22-dic |
| `CC-16` | Ubicuo | Para cada proveedor, el sistema debe calcular automáticamente `importe` como la suma exacta de los costos totales de línea (sin IVA) de los artículos que cotizó, redondeada a 4 decimales. | `T` | Campo formato 13 |
| `CC-17` | Ubicuo | Para cada proveedor, el sistema debe recibir `iva` (obligatorio, `>= 0.00`), `ret_iva` (opcional, valor por defecto `0.00`, `>= 0.00`) y `ret_isr` (opcional, valor por defecto `0.00`, `>= 0.00`) y calcular automáticamente `total = importe + iva - ret_iva - ret_isr` redondeado a 4 decimales. | `T` | Campos formato 14–17 / Regla 3 / Decisión 20-dic |
| `CC-18` | Si/entonces | Si el `total` calculado de algún proveedor es menor que `$0.00`, entonces el sistema debe rechazar el guardado. | `T` | Integridad financiera |

#### Criterios de evaluación

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `CC-19` | Ubicuo | Para cada proveedor del cuadro, el sistema debe registrar la evaluación de los 5 criterios fijos del Instructivo de Adjudicaciones Directas: `precio`, `tiempo_entrega`, `tiempo_respuesta`, `financiamiento` y `garantia`. | `T` | Campo formato 18 / Instructivo pág. 4 |
| `CC-20` | Ubicuo | Para cada criterio evaluado de cada proveedor, el sistema debe exigir una calificación entera manual de `0` a `9` (`0 <= calificación <= 9`) y una observación en texto no vacía. | `T` | Decisión 25-nov / Evidencia folio `00267` |
| `CC-21` | Si/entonces | Si falta alguno de los 5 criterios para un proveedor, una calificación está fuera del rango entero `0` a `9`, o su observación está vacía o solo contiene espacios, entonces el sistema debe rechazar el guardado. | `T` | Decisión 25-nov |
| `CC-22` | Ubicuo | Para cada proveedor, el sistema debe calcular automáticamente el puntaje total como la suma de sus 5 calificaciones (entero de `0` a `45`) y guardar en un campo propio del Cuadro Comparativo el puntaje total más alto entre los proveedores del cuadro. | `T` | Decisión 25-nov |

#### Adjudicación, justificación y montos finales

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `CC-23` | Ubicuo | Cada Cuadro Comparativo debe designar automáticamente como proveedor adjudicado al proveedor con el puntaje total más alto entre los proveedores del cuadro, cubriendo la solicitud completa. | `T` | Campo formato 19 / Decisión 25-nov |
| `CC-24` | Ubicuo | La justificación de adjudicación debe ser siempre opcional en el Cuadro Comparativo y conservarse si se captura, sin exigirla cuando el proveedor adjudicado tenga un total mayor al de otros proveedores. | `T` | Decisión 26-nov / Evidencia folio `00267` |
| `CC-25` | Ubicuo | El sistema debe aceptar la fecha de entrega (`delivery_date`) como dato opcional en el Cuadro Comparativo. | `T` | Campo formato 20 / Regla 3 |
| `CC-26` | Cuando | Cuando Recursos Materiales confirma el envío de la solicitud a `PENDIENTE_APROBACION_SUFICIENCIA` y la solicitud cuenta con un Cuadro Comparativo guardado, el sistema debe guardar en cada `product_items.final_amount` el costo total de línea **sin IVA** (`cantidad × costo_unitario`) correspondiente al proveedor adjudicado. | `T` | Regla 4 / Evidencia folio `00267` |
| `CC-27` | Cuando | Cuando Recursos Materiales confirma el envío de la solicitud a `PENDIENTE_APROBACION_SUFICIENCIA` y la solicitud cuenta con un Cuadro Comparativo guardado, el sistema debe registrar en la solicitud el proveedor adjudicado (`awarded_provider_id`) y los importes finales: subtotal sin IVA (`final_subtotal`), `final_iva`, `final_retention_iva`, `final_retention_isr` y `total_amount_final = final_subtotal + final_iva - final_retention_iva - final_retention_isr`. | `T` | Regla 3 y 4 / Evidencia folio `00267` |
| `CC-28` | Si/entonces | Si Recursos Materiales intenta enviar una solicitud con `purchase_type = COMPRA_ADJ_DIRECTA` a `PENDIENTE_APROBACION_SUFICIENCIA` sin contar con un Cuadro Comparativo guardado, entonces el sistema debe rechazar la transición (para `COMPRA_INVITACION` y `COMPRA_LICITACION`, el documento obligatorio es el Anexo Técnico según `AT-05`). | `T` | Integridad de flujo / Decisión 7-dic |

> **Nota sobre criterios de adjudicación:** Por definición vigente, los puntajes manuales no empatan; el proveedor ganador puede dejar artículos sin cotizar siempre que cotice al menos 1 (`CC-15`), mientras que los proveedores no ganadores pueden tener todos sus artículos sin cotizar Para **enviar a Suficiencia**, en cambio, el ganador debe cotizar todos los artículos del folio (`CC-15a`).

#### Generación de Excel (`.xlsx`) y firmas físicas

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `CC-29` | Mientras | Mientras exista un Cuadro Comparativo guardado para la solicitud, el sistema debe ofrecer la generación y descarga de su formato en Excel (`.xlsx`) con los datos capturados: cabecera (con `VARIOS` si hay más de 1 fila), tabla de productos con los proveedores capturados (de 1 a 3), totales desglosados, tabla de 5 criterios (`0–9`) con observaciones, puntajes totales (`0–45`), puntaje total más alto, proveedor adjudicado, justificación si existe y fecha de entrega si se capturó. | `D` | Decisión 25-nov / Formato oficial |
| `CC-30` | Ubicuo | El archivo Excel (`.xlsx`) generado del Cuadro Comparativo no debe incluir logos, encabezado ni los apartados de firmas físicas (campos 21–24 del formato oficial); debe dejar bloques marcados para que Recursos Materiales pegue el encabezado y las firmas. | `I` | Decisión 25-nov |
| `CC-31` | Ubicuo | Las firmas físicas gestionadas fuera del sistema sobre el Excel descargado/impreso no deben introducir estados ni pasos de aprobación digital adicionales en el flujo de solicitudes. | `I` | Regla 6 |

### 10.3 Escala de los 5 criterios

Cada uno de los 5 criterios (`precio`, `tiempo_entrega`, `tiempo_respuesta`, `financiamiento`, `garantia`) se captura manualmente con una calificación entera de **`0` a `9`** (puntaje total por proveedor de `0` a `45`) y su observación en texto obligatoria. El campo de **puntaje total más alto** del cuadro identifica al proveedor ganador.

Como referencia descriptiva del *Instructivo de Adjudicaciones Directas* (pág. 4), cada criterio evalúa:

| Código | Criterio | Qué evalúa |
|---|---|---|
| `precio` | Precio | Competitividad del precio frente al mercado |
| `tiempo_entrega` | Tiempo de entrega del bien o servicio | Cumplimiento o mejora respecto a la fecha requerida |
| `tiempo_respuesta` | Tiempo de respuesta en la información | Rapidez de atención y entrega de cotización/información |
| `financiamiento` | Financiamiento | Condiciones de crédito otorgadas frente a pago contra entrega |
| `garantia` | Garantía por defecto o vicio oculto | Cobertura y respaldo ante defectos o vicios ocultos |

### 10.4 Trazabilidad contra el formato oficial (campos 1–24)

| Campo del formato oficial | Nombre en el instructivo | Origen en SIGMAS / salida Excel (`.xlsx`) | Regla |
|---|---|---|---|
| `1` | No. solicitud | `purchase_requests.folio` (folio de la solicitud o subfolio, ej. `565-1`) | `CC-08` |
| `2` | Fecha | Fecha de elaboración/actualización registrada en el cuadro | `CC-10` |
| `3` | Área | `requester.department.name` | `CC-08` |
| `4` | Componente | Clave/nombre desde `request_components` (`VARIOS` en nombre y clave si hay más de 1 fila) | `CC-08` |
| `5` | Actividad | Clave/nombre desde `request_components` (`VARIOS` en nombre y clave si hay más de 1 fila) | `CC-08` |
| `6` | Fuente de financiamiento | Clave/nombre desde `request_components` (`25`, `11`, `14`; `VARIOS` en nombre y clave si hay más de 1 fila) | `CC-08` |
| `7` | No. artículo | Cantidad de artículos por partida (`product_items.quantity`, respetando orden `product_items.position`, conforme al ejemplo real `00267`) | `CC-09` |
| `8` | Partida COG | `product_items` → `budget_items.code` | `CC-09` |
| `9` | Unidades | Únicamente el nombre de la unidad de medida (`measurement_units.name`, conforme al ejemplo real `00267`) | `CC-09` |
| `10` | Descripción del artículo | `product_items.description` | `CC-09` |
| `11` | Nombre de los proveedores (de 1 a 3) | Catálogo de proveedores activos del sistema | `CC-11`, `CC-12` |
| `12` | Costo unitario y costo total | Costo unitario sin IVA capturado (o `NULL` si no cotizó) y `cantidad × costo_unitario` | `CC-13`, `CC-14` |
| `13` | Importe | Suma de costos totales de línea sin IVA por proveedor | `CC-16` |
| `14` | IVA | Capturado por proveedor (`>= 0.00`) | `CC-17` |
| `15` | RET IVA | Capturado por proveedor (por defecto `0.00`) | `CC-17` |
| `16` | RET ISR | Capturado por proveedor (por defecto `0.00`) | `CC-17` |
| `17` | Total | `importe + iva - ret_iva - ret_isr` (`>= 0.00`) | `CC-17`, `CC-18` |
| `18` | Observaciones (criterios) | 5 criterios manuales (`0–9`), observación obligatoria, puntaje total (`0–45`) y campo extra con el puntaje total más alto | `CC-19` a `CC-22` |
| `19` | Proveedor adjudicado | Proveedor con el puntaje total más alto + justificación opcional | `CC-22`, `CC-23`, `CC-24` |
| `20` | Fecha de entrega | Dato opcional capturado en el cuadro (incluido en el Excel) | `CC-25`, `CC-29` |
| `21–24` | Firmas (`Elaboró`, `Supervisó`, `Autorizó`, `V.B. del área solicitante`) | **Excluidos del Excel (`.xlsx`) generado.** El archivo deja un bloque marcado para que Recursos Materiales pegue las firmas (en BD se conserva la auditoría de quien capturó el cuadro) | `CC-10`, `CC-30`, `CC-31` |

### 10.5 Comprobación aritmética con el ejemplo real (Folio `00267`)

En la evidencia del folio `00267` (Cuadro Comparativo del `17/07/2026` y Solicitud del `01/07/2026`), el proveedor adjudicado **MEXDAN SOLUCIONES S.A. DE C.V.** cotizó:

| Concepto | Importe | Dónde queda en el sistema |
|---|---:|---|
| Suma de los 5 artículos sin IVA (`290.00 + 55.00 + 1,425.00 + 2,125.00 + 6,206.90`) | `$10,101.90` | Suma de `product_items.final_amount` (`CC-26`) y subtotal del cuadro (`CC-16`) |
| `IVA` | `+ $1,616.30` | Desglose fiscal del cuadro y de la solicitud (`CC-17`, `CC-27`) |
| `RET IVA` | `- $0.00` | Desglose fiscal (`0.00` por defecto si no se captura, `CC-17`, `CC-27`) |
| `RET ISR` | `- $0.00` | Desglose fiscal (`0.00` por defecto si no se captura, `CC-17`, `CC-27`) |
| **Total final (`Importe + IVA - Ret. IVA - Ret. ISR`)** | **`$11,718.20`** | `purchase_requests.total_amount_final` enviado a Suficiencia (`CC-27`) |

- El 3.er proveedor (`COMERCIALIZADORA ALLFIND S. DE R. DE C.V.`) dejó el artículo 2 sin cotizar (`CC-14`).
- El 2.º proveedor (`NANCY MAYA ESTRADA`) cotizó todos los artículos con un total menor (`$8,270.80 < $11,718.20`); bajo `CC-24` la justificación al adjudicar a Mexdan es opcional y se conserva si se captura (en el formato físico se asentó: evaluación superior de criterios / mejores condiciones para el Estado).

## 11. Anexo técnico (Invitación y Licitación)

### 11.1 Alcance y relación con el flujo

El **Anexo Técnico** es el documento técnico que captura el Departamento de Recursos Materiales y Servicios durante el estado `EN_REVISION_RECURSOS` para describir las características técnicas de los bienes o servicios solicitados. Tiene una relación **1:1 por solicitud** y aplica únicamente a Invitación y Licitación (decisión 22-dic):

- **Obligatoriedad por modalidad:**
  - En **`COMPRA_INVITACION`** y **`COMPRA_LICITACION`**, el Anexo Técnico es **obligatorio** antes de registrar el proveedor y el monto final ([sección 11.5](#115-registro-final-en-mostrador-invitación-y-licitación-decisión-15-dic-y-18-dic)). El Cuadro Comparativo no aplica.
  - En **`COMPRA_ADJ_DIRECTA`**, **`COMPRA_MOSTRADOR`** o cuando `purchase_type = NULL`, el Anexo Técnico **no aplica** (descartado en Adjudicación directa el 22-dic).
- **Independencia total de la solicitud y referencia visual:** El Anexo Técnico **no modifica** ningún dato de la solicitud original (`purchase_requests`, `request_components` ni `product_items`); únicamente **precarga** los datos de la solicitud para consulta y para inicializar `Especificaciones técnicas` y `P.E.`. Los montos capturados en el Anexo Técnico (`subtotal`, `iva` y `total`) son exclusivamente para este documento y **nunca alteran** ni se precargan en `product_items.final_amount`, `final_subtotal`, `final_iva`, `total_amount_final` ni en la distribución por actividad (decisión 22-dic). En la bandeja de **Licitaciones e invitaciones** se muestran 3 columnas separadas (`Importe estimado`, `Anexo técnico` e `Importe final`), y en el diálogo de registro de proveedor y monto final el monto del Anexo Técnico se muestra únicamente como texto de referencia junto a «Total estimado» (advirtiendo si el anexo contiene partidas movidas a un subfolio por segmentación).
- **Registro final en Invitación y Licitación:** con el Anexo Técnico se hacen, fuera del sistema, el procedimiento y el contrato. Después Recursos Materiales registra **1 proveedor activo** (`awarded_provider_id`), **subtotal** (`final_subtotal > $0.00`) e **IVA** (`final_iva >= $0.00`), con retenciones en `0.00`, `product_items.final_amount` en `0.00` y mostrando el monto final calculado **`total_amount_final = final_subtotal + final_iva`**. La solicitud pasa a `APRUEBA_SUFICIENCIA` para que Servicios Administrativos la finalice (`FINALIZADA`) ([sección 11.5](#115-registro-final-en-mostrador-invitación-y-licitación-decisión-15-dic-y-18-dic)).
- **Edición y eliminación sin borradores, solo lectura y bandeja propia:** La captura se guarda completa en una sola exhibición (sin borradores parciales). Mientras la solicitud siga en `EN_REVISION_RECURSOS`, puede editarse (enviándolo completo) o eliminarse (lo que desbloquea el cambio de `purchase_type`; la segmentación sí se permite con el anexo guardado según `AT-08`). Al registrar el proveedor y el monto final en Invitación y Licitación (pasando a `APRUEBA_SUFICIENCIA` y después a `FINALIZADA`), el Anexo Técnico queda en **solo lectura**. Si la solicitud es rechazada por Recursos Materiales (`RECHAZA_RECURSOS`, previo aviso al usuario), el Anexo Técnico guardado se **elimina automáticamente al momento del rechazo**. Se consulta tanto desde el detalle de la solicitud como en una **bandeja dedicada `"Anexo técnico"`** en Recursos Materiales.
- **Múltiples componentes / distribuciones sin `VARIOS`, totales debajo de la tabla y sin firmas:** En el Anexo Técnico no se permite escribir `VARIOS`. Cuando una solicitud tiene más de 1 fila de distribución en `request_components`, Recursos Materiales asigna cada partida de `product_items` a una distribución o la **desglosa en varias filas** (una por distribución, sin repetir la misma distribución en la misma partida) capturando manualmente el importe de cada fila cuadrando exacto a 4 decimales contra `product_items.estimated_amount` y conservando `Cantidad` y `P.U.` originales, garantizando que todas las partidas estén cubiertas y cada distribución tenga al menos 1 fila (incluso si hay más distribuciones que partidas). Los campos **15 (`Subtotal`), 16 (`IVA`) y 17 (`Total`)** se capturan a nivel documento (el subtotal se precarga con el monto estimado de la solicitud sin IVA y el total se calcula como `Subtotal + IVA`) y se imprimen debajo de la tabla en el Excel; los apartados de firmas, rúbricas, hoja 2 y oficio de solicitud siguen fuera del sistema.

### 11.2 Reglas de negocio verificables (EARS)

Leyenda de método de verificación: **T** = Prueba automatizada (`Test`), **A** = Análisis o cálculo (`Analysis`), **I** = Inspección de código/documento (`Inspection`), **D** = Demostración funcional (`Demonstration`).

#### Activación, permisos, obligatoriedad y ciclo de vida

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `AT-01` | Complejo | Mientras una solicitud esté en estado `EN_REVISION_RECURSOS` y su `purchase_type` sea `COMPRA_INVITACION` o `COMPRA_LICITACION`, el sistema debe habilitar la captura, edición y eliminación del Anexo Técnico (y rechazarlo si `purchase_type` es `COMPRA_ADJ_DIRECTA`, `COMPRA_MOSTRADOR` o `NULL`). | `T` | Flujo / Decisión 7-dic, actualizada 22-dic |
| `AT-02` | Ubicuo | El sistema debe restringir la captura, edición, eliminación, listado en bandeja y descarga del Excel (`.xlsx`) del Anexo Técnico exclusivamente a usuarios activos con el rol `recursos_materiales`, permitiendo su consulta en solo lectura dentro del detalle de solicitud únicamente a `recursos_materiales` y `servicios_administrativos`. | `T` | Seguridad / Sec. 1, 6 y 14 |
| `AT-03` | Complejo | Cada solicitud puede tener como máximo 1 Anexo Técnico; mientras la solicitud permanezca en `EN_REVISION_RECURSOS`, el sistema debe permitir editarlo (enviándolo completo, sin borradores parciales) o eliminarlo; una vez que pase a `APRUEBA_SUFICIENCIA` o `FINALIZADA` debe mantenerlo en solo lectura rechazando cualquier edición, eliminación o creación adicional por el usuario (eliminándose automáticamente si la solicitud es rechazada en `RECHAZA_RECURSOS`). | `T` | Relación 1:1 / Decisión 7-dic / 10-dic / 15-dic / 21-dic / 22-dic |
| `AT-04` | Cuando | Cuando Recursos Materiales guarda, actualiza o elimina un Anexo Técnico, el sistema debe mantener el estado de la solicitud en `EN_REVISION_RECURSOS` sin realizar transición automática. | `T` | Flujo / Decisión 7-dic |
| `AT-05` | Si/entonces | Si Recursos Materiales intenta registrar el proveedor y el monto final de una solicitud con `purchase_type` en `{COMPRA_INVITACION, COMPRA_LICITACION}` sin contar con un Anexo Técnico guardado, entonces el sistema debe rechazar el registro. | `T` | Decisión 7-dic / 15-dic, actualizada 22-dic |
| `AT-06` | Complejo | Mientras una solicitud con `purchase_type` en `{COMPRA_INVITACION, COMPRA_LICITACION}` esté en `EN_REVISION_RECURSOS` y cuente con Anexo Técnico guardado, cuando Recursos Materiales confirme el registro del proveedor y el monto final, el sistema debe exigir un proveedor activo (`awarded_provider_id`), un subtotal (`final_subtotal > $0.00`, 4 decimales) y un IVA (`final_iva >= $0.00`, 4 decimales), fijar `final_retention_iva = 0.00`, `final_retention_isr = 0.00`, dejar `product_items.final_amount = 0.00` y calcular `total_amount_final = redondear(final_subtotal + final_iva, 4)`. | `T` | Decisión 7-dic / 15-dic |
| `AT-07` | Si/entonces | Si al registrar el proveedor y el monto final de una solicitud en `COMPRA_INVITACION` o `COMPRA_LICITACION` el proveedor no existe o está inactivo, `final_subtotal <= $0.00` o `final_iva < $0.00`, entonces el sistema debe rechazar el registro. | `T` | Integridad financiera / Decisión 7-dic / 15-dic |
| `AT-08` | Si/entonces | Si una solicitud en `EN_REVISION_RECURSOS` cuenta con un Anexo Técnico guardado, entonces el sistema debe rechazar el cambio de `purchase_type` hasta que sea eliminado; la **segmentación sí se permite** conservando intacto el anexo original mediante snapshot en `technical_annex_items` con `source_folio` (mostrando `(<subfolio>)` al final de la columna 8 `Especificaciones técnicas` para las partidas movidas, sin crear anexo en el subfolio), de modo que ni editar el anexo original ni rechazar/reenviar el subfolio borren esas partidas. | `T` | Integridad de flujo / Decisión 7-dic, actualizada 21-dic y 22-dic |
| `AT-09` | Si/entonces | Si una solicitud cuenta con más de 1 fila de distribución en `request_components`, entonces Recursos Materiales debe asignar cada partida de `product_items` a 1 o más filas de distribución distintas (`request_components.id`), garantizando que todas las partidas estén cubiertas y que cada distribución tenga al menos 1 fila (en ningún caso se sustituyen los datos por `VARIOS`). Cuando una partida se divide en 2+ distribuciones, se captura manualmente el importe de cada fila (`> 0`, máx. 4 decimales) y la suma debe cuadrar exacto con `product_items.estimated_amount`. | `T` | Decisión 7-dic, actualizada 18-dic y 21-dic |

#### Datos heredados, inmutabilidad y auditoría

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `AT-10` | Ubicuo | El sistema debe tomar automáticamente de la solicitud (sin permitir alterarlos en el Anexo Técnico): la clave de componente del catálogo (`components.code`, sin prefijos adicionales), la clave de actividad (`activities.code`), la clave de unidad responsable (`administrative_units.code`), el nombre del presupuesto a afectar (`funding_sources.name`, sin código numérico), la partida COG (`budget_items.code`), la cantidad (`product_items.quantity`), el nombre de la unidad de medida (`measurement_units.name`) y el nombre completo del solicitante (`users.first_name` + `users.last_name`, sin título). | `T` | Campos formato 1–7 y 11 / Decisión 7-dic |
| `AT-11` | Ubicuo | El Anexo Técnico no debe modificar ningún dato de `purchase_requests`, `request_components` ni `product_items`, y los `P.U.` e importes del Anexo Técnico nunca deben alterar `product_items.final_amount`, `final_subtotal`, `final_iva` ni `total_amount_final` de la solicitud. | `T` | Decisión 7-dic |
| `AT-12` | Cuando | Cuando se guarda o actualiza un Anexo Técnico, el sistema debe registrar automáticamente el identificador del usuario autenticado (`created_by` / `updated_by`) y las marcas de tiempo (`created_at` / `updated_at`). | `T` | Auditoría |

#### Partidas, campos editables y cálculos

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `AT-13` | Ubicuo | Cada Anexo Técnico debe incluir exactamente el conjunto completo de artículos de `product_items` de la solicitud, sin permitir omitir ni agregar renglones ni persistir borradores parciales; la vista previa y el Excel (`.xlsx`) deben ordenarse por clave de componente, clave de actividad, clave de presupuesto y `product_items.position`. | `T` | Integridad 1:1, actualizada 18-dic |
| `AT-14` | Ubicuo | Para cada artículo del Anexo Técnico, el sistema debe tomar `Especificaciones técnicas` de `product_items.description`, sin permitir editarlas dentro del Anexo Técnico; si el artículo fue movido posteriormente a un subfolio por segmentación, la vista previa y el Excel muestran `(<subfolio>)` al final de esa columna. | `T` | Campo formato 8 / Decisión 7-dic, actualizada 21-dic |
| `AT-15` | Ubicuo | El Anexo Técnico toma el `P.U.` de `product_items.estimated_unit_price` sin permitir editarlo. En una sola fila, `IMPORTE = product_items.estimated_amount`. Si se divide entre varias distribuciones, cada fila conserva la cantidad y el precio unitario originales y muestra el importe asignado manualmente a esa distribución. | `T` | Campos formato 9–10 / Precio unitario estimado original |
| `AT-16` | Ubicuo | Cada Anexo Técnico debe capturar a nivel documento `subtotal` (obligatorio, `> 0`, precargado con `purchase_requests.total_amount_estimated` sin IVA y editable) e `iva` (opcional, `>= 0`; vacío se guarda como `0`), ambos con hasta 4 decimales, calcular automáticamente `total = redondear(subtotal + iva, 4)` e imprimir los 3 renglones (`SUBTOTAL`, `IVA`, `TOTAL`) debajo de la tabla en la vista previa y en el Excel (`.xlsx`). | `T` | Decisión 21-dic |
| `AT-17` | Ubicuo | Cada Anexo Técnico debe capturar una sola vez a nivel de documento (repitiéndose en cada renglón al exportar) los 4 campos opcionales: `P.E.` (precargado con `requester.department.name` y editable), `Clave de proyecto`, `Nombre del proyecto` y `Mes de programación del recurso` (formato año y mes `YYYY-MM`, ej. `2026-08`). | `T` | Campos formato 12–14 y ejemplo real / Decisión 7-dic |

#### Bandeja, descarga en Excel (`.xlsx`) y aspectos fuera del sistema

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `AT-18` | Ubicuo | El módulo de Recursos Materiales debe incluir una bandeja dedicada llamada `"Anexo técnico"` para listar y consultar los Anexos Técnicos guardados con filtros por periodo/trimestre sobre la fecha de la solicitud original (`COALESCE(parent.created_at, pr.created_at)`), además de permitir seleccionar varios anexos para previsualizar y descargar un Excel (`.xlsx`) consolidado con el mismo orden que las bandejas (año y folio descendentes; subfolios ascendentes: `005`, `005-1`, `005-2`) y sumando sus `subtotal`, `iva` y `total` al final de la tabla. | `D` | Decisión 7-dic, actualizada 21-dic |
| `AT-19` | Mientras | Mientras exista un Anexo Técnico guardado para la solicitud, el sistema debe ofrecer la descarga de su archivo en Excel (`.xlsx`) con las 15 columnas (campos 1–14 del formato oficial más la columna 15 `MES DE PROGRAMACIÓN DEL RECURSO` siempre visible en la tabla: vacía si no se capturó, o formateada como `mmm-aa` en español, ej. `ago-26`, si se capturó) y los 3 renglones `SUBTOTAL`, `IVA` y `TOTAL` debajo de la tabla. | `D` | Formato oficial y ejemplo real / Decisión 7-dic, actualizada 21-dic |
| `AT-20` | Ubicuo | El archivo Excel (`.xlsx`) generado del Anexo Técnico no debe incluir hoja 2, oficio de solicitud ni apartados de firmas o rúbricas físicas; los aspectos narrativos del instructivo (origen nacional/extranjero, adjudicación por partida o concepto, capacitación y normas NOM/NMX/ISO) se redactan libremente dentro de `Especificaciones técnicas`. | `I` | Instructivo / Decisión 7-dic, actualizada 21-dic |

### 11.3 Trazabilidad contra el formato oficial y el ejemplo real (campos 1–17 y columna 15)

| Campo del formato / ejemplo | Nombre en el formato / instructivo | Origen en SIGMAS / salida Excel (`.xlsx`) | Regla |
|---|---|---|---|
| `1` | Clave de componente | `request_components` → `components.code` (clave del catálogo SIGMAS) | `AT-09`, `AT-10` |
| `2` | Clave de actividad | `request_components` → `activities.code` (clave del catálogo SIGMAS) | `AT-09`, `AT-10` |
| `3` | Clave unidad responsable | `components` → `administrative_units.code` | `AT-09`, `AT-10` |
| `4` | Presupuesto a afectar | `request_components` → `funding_sources.name` (solo nombre, sin código) | `AT-09`, `AT-10` |
| `5` | Número de partida del COG | `product_items` → `budget_items.code` (respetando `product_items.position`) | `AT-10`, `AT-13` |
| `6` | Cantidad | `product_items.quantity` | `AT-10`, `AT-13` |
| `7` | Unidad | `product_items` → `measurement_units.name` | `AT-10`, `AT-13` |
| `8` | Especificaciones técnicas | `product_items.description`, sin edición en el Anexo | `AT-11`, `AT-14`, `AT-20` |
| `9` | P.U. | `product_items.estimated_unit_price`, sin edición en el Anexo | `AT-11`, `AT-15` |
| `10` | Importe | `product_items.estimated_amount` exacto cuando va en una sola fila; importe asignado manualmente cuando se divide entre varias distribuciones | `AT-11`, `AT-15` |
| `11` | Nombre del solicitante | `users.first_name + ' ' + users.last_name` de `requested_by` (sin `title`) | `AT-10` |
| `12` | P.E. | Nivel documento (repetido por fila): precargado con `requester.department.name`, editable y opcional | `AT-17` |
| `13` | Clave de proyecto | Nivel documento (repetido por fila): texto opcional | `AT-17` |
| `14` | Nombre del proyecto | Nivel documento (repetido por fila): texto opcional | `AT-17` |
| `15` (ejemplo real) | Mes de programación del recurso | Nivel documento (repetido por fila): opcional (`YYYY-MM`), siempre visible en el Excel como `mmm-aa` (ej. `ago-26`) o en blanco | `AT-17`, `AT-19` |
| `15–17` (formato oficial) | Subtotal / IVA / Total | Nivel documento debajo de la tabla: `subtotal` (obligatorio, precargado con el monto estimado sin IVA, editable), `iva` (editable, vacío = `0`) y `total` (`subtotal + iva`). En consolidado se imprimen sumados. | `AT-16`, `AT-18`, `AT-19` |

### 11.4 Nota sobre catálogo de presupuestos

En el formato e instructivo oficial se contempla la combinación `Federal/Fiscal`. Ya está en el catálogo `funding_sources` con la clave `25/11` ("Recurso Federal/Fiscal") y no cambia las reglas de esta sección.

### 11.5 Registro final en Mostrador, Invitación y Licitación (decisión 15-dic, 18-dic y 21-dic)

En `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` y `COMPRA_LICITACION` no hay Cuadro Comparativo, segunda revisión de Suficiencia ni orden de compra. Recursos Materiales registra el proveedor y el monto final, la solicitud pasa a `APRUEBA_SUFICIENCIA` y **Servicios Administrativos la finaliza** (`FINALIZADA`).

- **Invitación y Licitación:** con el Anexo Técnico, el procedimiento (estudio de mercado) y el contrato se hacen **fuera del sistema**; el presupuesto también se resuelve por fuera.
- **Mostrador (decisión 18-dic):** no lleva Anexo Técnico. Recursos Materiales elige el proveedor y captura el subtotal y el IVA. Al guardarlos, la solicitud pasa a `APRUEBA_SUFICIENCIA` para que Servicios Administrativos la finalice.

Las reglas `IL-01` a `IL-07` aplican a las tres modalidades; en `IL-01` el Anexo Técnico guardado solo se exige en Invitación y Licitación (`AT-05`).

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `IL-01` | Complejo | Mientras una solicitud con `purchase_type` en `{COMPRA_MOSTRADOR, COMPRA_INVITACION, COMPRA_LICITACION}` esté en `EN_REVISION_RECURSOS` (en Invitación y Licitación, con Anexo Técnico guardado), cuando Recursos Materiales confirme el registro del proveedor y el monto final (`AT-06`, `AT-07`), el sistema debe cambiar el estado a `APRUEBA_SUFICIENCIA` y registrar la decisión `APROBADO` en `purchase_request_history`. Posteriormente, Servicios Administrativos la finaliza (`APRUEBA_SUFICIENCIA` → `FINALIZADA`) sin orden de compra. | `T` | Decisión 15-dic, actualizada 21-dic |
| `IL-02` | Ubicuo | El sistema no debe enviar a `PENDIENTE_APROBACION_SUFICIENCIA` ninguna solicitud de `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` o `COMPRA_LICITACION`, ni validar su monto final contra lo aprobado en la primera revisión de Suficiencia. | `T` | Decisión 15-dic |
| `IL-03` | Ubicuo | El sistema no debe permitir autorizar, generar ni consultar orden de compra en solicitudes de `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` o `COMPRA_LICITACION`, pero **sí** debe mostrarlas en la bandeja de `servicios_administrativos` desde `APRUEBA_SUFICIENCIA` en adelante para que las finalice. | `T` | Decisión 15-dic, actualizada 21-dic |
| `IL-04` | Mientras | En `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` y `COMPRA_LICITACION`, el sistema debe permitir la página 1 desde `APRUEBA_SUFICIENCIA` (solicitante y Servicios Administrativos); el reverso (página 2) debe estar disponible para Servicios Administrativos desde `APRUEBA_SUFICIENCIA` y para el solicitante cuando esté en `FINALIZADA`. | `T` | Decisión 15-dic, actualizada 21-dic |
| `IL-05` | Ubicuo | En el reverso de `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` y `COMPRA_LICITACION`, el importe neto y su cantidad con letra deben salir de `total_amount_final`, el banco, la CLABE y el correo del proveedor registrado, y la fecha de pedido y la fecha de entrega deben quedar en blanco para llenado manual. | `T` | Decisión 15-dic |
| `IL-06` | Ubicuo | En la página 1 de `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` y `COMPRA_LICITACION`, el importe de cada renglón debe quedar en blanco (porque `product_items.final_amount = 0.00`) y la tabla de totales conserva el formato oficial mostrando el subtotal, el IVA, las retenciones (`RETENCIÓN DE IVA` y `RETENCIÓN DE ISR`) en `$0.00` y el total registrados (decisión 22-dic). | `T` | Decisión 15-dic, actualizada 22-dic |
| `IL-07` | Ubicuo | Ningún estado del sistema debe llevar la palabra "contrato": el estado final de Mostrador, Invitación y Licitación es `FINALIZADA`. | `I` | Decisión 15-dic |

## 12. Segunda validación de suficiencia presupuestal (montos finales)

### 12.1 Alcance y relación con el flujo

La **segunda validación de suficiencia presupuestal** ocurre cuando Recursos Materiales concluye el estudio de mercado (solo en `COMPRA_ADJ_DIRECTA`; Mostrador, Invitación y Licitación no pasan por aquí, ver [sección 11.5](#115-registro-final-en-mostrador-invitación-y-licitación-decisión-15-dic-y-18-dic)) y confirma el envío explícito de la solicitud a `PENDIENTE_APROBACION_SUFICIENCIA`, quedando el Cuadro Comparativo en solo lectura.

- **Independencia por folio:** Cada solicitud original y cada subfolio derivado (`segment_number > 0`) sigue este flujo de manera independiente en su propia validación.
- **Criterio presupuestal sin bloqueo ni vuelta a líderes:** Cuando `total_amount_final` supera a `total_amount_estimated`, el sistema muestra una alerta visual destacada con la diferencia, pero la decisión queda a criterio de Suficiencia (no hay bloqueo automático ni regreso a los líderes de actividad).
- **Decisión y retorno tras rechazo:** Aprobar (`APRUEBA_SUFICIENCIA`) solo requiere confirmación (justificación opcional), **no** genera archivos nuevos todavía y deja la solicitud sin posibilidad de modificación o devolución hacia atrás. Rechazar (`RECHAZA_SUFICIENCIA_FINAL`) exige justificación obligatoria, **elimina al momento** el Cuadro Comparativo guardado (limpiando modalidad, proveedor adjudicado y montos finales) y **regresa la solicitud al solicitante** para que la edite y reinicie el flujo completo desde `SOLICITADO`.
- **Exclusividad de documentos del estudio:** El Cuadro Comparativo (`CC-03`) y el Anexo Técnico (`AT-02`) permanecen bloqueados para Suficiencia; únicamente `recursos_materiales` los captura/edita y `servicios_administrativos` puede consultarlos en solo lectura dentro del detalle al finalizar. En las bandejas de los demás roles (`/mine`, `/leader`, `/sufficiency`) la API envía `comparativeChart` y `technicalAnnex` en `null`.
- **Fuera del alcance de esta sección:** La generación real en servidor de archivos `.xlsx` y el flujo de Orden de compra (ver [sección 14](#14-servicios-administrativos-revisa-y-reverso-de-solicitud) y [sección 18](#18-pendientes-por-definir)).

### 12.2 Reglas de negocio verificables (EARS)

Leyenda de método de verificación: **T** = Prueba automatizada (`Test`), **A** = Análisis o cálculo (`Analysis`), **I** = Inspección de código/documento (`Inspection`), **D** = Demostración funcional (`Demonstration`).

#### Activación, permisos e integridad

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `SF-01` | Mientras | Mientras una solicitud esté en estado `PENDIENTE_APROBACION_SUFICIENCIA`, el sistema debe habilitar la decisión de segunda validación presupuestal (aprobar o rechazar). | `T` | Flujo / Decisión 8-dic |
| `SF-02` | Ubicuo | El sistema debe restringir la ejecución de la segunda validación presupuestal exclusivamente a usuarios activos con el rol `suficiencia_presupuestal` en la base de datos. | `T` | Seguridad / Sec. 1 y 6 |
| `SF-03` | Si/entonces | Si se intenta ejecutar la segunda validación presupuestal sobre una solicitud cuyo estado sea distinto de `PENDIENTE_APROBACION_SUFICIENCIA`, entonces el sistema debe rechazar la operación sin modificar la solicitud ni registrar historial (respondiendo no encontrada si la solicitud aún no es visible para Suficiencia, o error de transición inválida `InvalidStatusTransitionError` si ya es visible). | `T` | Integridad de flujo / Sec. 5 y 6 |
| `SF-04` | Si/entonces | Si una solicitud en `PENDIENTE_APROBACION_SUFICIENCIA` carece de proveedor adjudicado (`awarded_provider_id = NULL`) o tiene `total_amount_final <= $0.00`, entonces el sistema debe rechazar la aprobación en segunda validación sin cambiar su estado. | `T` | Integridad financiera / Decisión 8-dic |
| `SF-05` | Ubicuo | El sistema debe aplicar la segunda validación presupuestal solo a `COMPRA_ADJ_DIRECTA` y evaluar de forma independiente cada solicitud original y cada subfolio derivado (`segment_number > 0`). | `T` | Sec. 5.3 / Decisión 8-dic / 15-dic / 18-dic |

#### Decisión, montos e historial

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `SF-06` | Cuando | Cuando Suficiencia confirma la aprobación de una solicitud en `PENDIENTE_APROBACION_SUFICIENCIA`, el sistema debe cambiar su estado a `APRUEBA_SUFICIENCIA` dentro de una transacción con bloqueo de fila sin exigir justificación (conservándola si se proporciona). | `T` | Flujo / Decisión 8-dic |
| `SF-07` | Cuando | Cuando Suficiencia aprueba una solicitud en `PENDIENTE_APROBACION_SUFICIENCIA`, el sistema no debe generar archivos de documentos ni crear registros de Orden de compra como parte de esa transición. | `I` | Alcance / Decisión 8-dic |
| `SF-08` | Cuando | Cuando Suficiencia confirma el rechazo de una solicitud en `PENDIENTE_APROBACION_SUFICIENCIA` con una justificación no vacía, el sistema debe cambiar su estado a `RECHAZA_SUFICIENCIA_FINAL` dentro de una transacción con bloqueo de fila, eliminar su Cuadro Comparativo si existe, limpiar modalidad, proveedor adjudicado y montos finales, y devolverla al solicitante para su edición y reenvío. | `T` | Sec. 5.2 / Decisión 8-dic, 10-dic y 22-dic |
| `SF-09` | Si/entonces | Si Suficiencia intenta rechazar en segunda validación sin proporcionar justificación o con texto compuesto únicamente por espacios, entonces el sistema debe rechazar la operación sin modificar el estado de la solicitud. | `T` | Sec. 5.2 y 7 |
| `SF-10` | Donde | Donde `total_amount_final` supere a `total_amount_estimated`, el sistema debe permitir a Suficiencia tanto aprobar (`APRUEBA_SUFICIENCIA`) como rechazar (`RECHAZA_SUFICIENCIA_FINAL`) sin bloqueo automático y sin devolver la solicitud a los líderes de actividad. | `T` | Decisión 8-dic |
| `SF-11` | Cuando | Cuando Suficiencia ejecuta una decisión de segunda validación, el sistema debe insertar un registro inmutable en el historial con `status_before = PENDIENTE_APROBACION_SUFICIENCIA`, `status_after` (`APRUEBA_SUFICIENCIA` o `RECHAZA_SUFICIENCIA_FINAL`), `decision` (`APROBADO` o `RECHAZADO`), `user_id` del usuario autenticado, `request_component_id = NULL`, la justificación si existe y la fecha de decisión. | `T` | Auditoría / Sec. 7 |

#### Bandejas, etapas, visibilidad e interfaz

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `SF-12` | Mientras | Mientras una solicitud esté en `PENDIENTE_APROBACION_SUFICIENCIA`, el sistema debe mostrarla en la bandeja dedicada `"Segunda validación presupuestal"` y en la pestaña `"Por decidir"` (`por_validar`) de Suficiencia, y en la pestaña `"En proceso"` de Recursos Materiales, Solicitante y Líder de actividad. | `T` | Sec. 6 / Decisión 8-dic |
| `SF-13` | Mientras | Mientras una solicitud esté en `{APRUEBA_SUFICIENCIA, AUTORIZA_ORDEN_COMPRA, FINALIZADA}`, el sistema debe clasificarla en la pestaña `"Aprobadas"` de la bandeja de Suficiencia; en Recursos Materiales `AUTORIZA_ORDEN_COMPRA` va en `"Por validar"` (le toca generar la orden). | `T` | Sec. 6 / Decisión 8-dic y 11-dic |
| `SF-14` | Mientras | Mientras una solicitud esté en `APRUEBA_SUFICIENCIA` o `AUTORIZA_ORDEN_COMPRA`, el sistema debe mantenerla en la pestaña `"En proceso"` de las bandejas de Solicitante y Líder de actividad, pasando a `"Aprobadas"` al cambiar a `FINALIZADA`. | `T` | Sec. 6 / Decisión 8-dic y 11-dic |
| `SF-15` | Ubicuo | Una vez aprobada la segunda validación (`APRUEBA_SUFICIENCIA`), el sistema no debe permitir rechazos ni devoluciones posteriores hacia Recursos Materiales ni al solicitante. | `T` | Sec. 5.2 / Decisión 11-dic |
| `SF-16` | Mientras | Mientras una solicitud esté en `RECHAZA_SUFICIENCIA_FINAL`, el sistema debe mostrarla en la pestaña `"Rechazadas"` con su justificación visible en el historial para Solicitante, Líderes de actividad involucrados, Suficiencia y Recursos Materiales (habilitando su edición y reenvío únicamente al Solicitante dueño del folio). | `T` | Sec. 6, 7 y 5.2 |
| `SF-17` | Mientras | Mientras Suficiencia consulte el detalle de una solicitud en `PENDIENTE_APROBACION_SUFICIENCIA`, `APRUEBA_SUFICIENCIA` o `RECHAZA_SUFICIENCIA_FINAL`, la interfaz debe mostrar la tarjeta de segunda validación con: solicitante, área solicitante, modalidad (`purchase_type`), proveedor adjudicado, monto total estimado, monto total final, desglose fiscal (subtotal sin IVA, IVA y retenciones si existen), diferencia entre final y estimado con alerta visual destacada cuando `total_amount_final > total_amount_estimated`, y comparativo estimado vs final por actividad. | `D` | Decisión 8-dic |
| `SF-18` | Ubicuo | El sistema debe mantener restringida la consulta del Cuadro Comparativo (`CC-03`) y del Anexo Técnico (`AT-02`) en la vista de Suficiencia, habilitando únicamente su lectura dentro del detalle para `servicios_administrativos` además de `recursos_materiales`. | `T` | Seguridad / Sec. 10, 11 y 14 |

## 13. Proveedores (Recursos Materiales)

- **Permiso exclusivo:** únicamente usuarios activos con el rol `recursos_materiales` en la base de datos pueden crear, editar y desactivar proveedores (y consultar el catálogo de administración).
- **Domicilio fiscal en columnas:** la tabla `providers` guarda el domicilio fiscal en columnas propias (`tax_street_type`, `tax_street`, `tax_exterior_number`, `tax_interior_number`, `tax_settlement_type`, `tax_settlement`, `tax_locality_code`, `tax_locality`, `tax_municipality_code`, `tax_municipality`, `tax_state_code`, `tax_state` y `tax_postal_code`), no en JSON (decisión 11-dic). Los 13 campos son **obligatorios** (`NOT NULL`) al dar de alta un proveedor; al editar pueden cambiarse, pero no quedar vacíos ni eliminarse. El código postal admite solo números, máximo 5 dígitos.
- **Registro desde la bandeja `"Proveedores"`:** no existe agregado rápido desde las pantallas de compra; todo proveedor nuevo debe registrarse directamente desde la bandeja `"Proveedores"` de Recursos Materiales antes de seleccionarlo en una compra o cuadro comparativo.
- **Bandeja de Proveedores (CRUD):** Recursos Materiales cuenta con una bandeja dedicada `"Proveedores"` para listar, buscar por nombre o RFC, filtrar por activos/inactivos, dar de alta proveedores (`rfc` de 12–13 caracteres normalizado a mayúsculas y único en BD, `name` y domicilio fiscal completo obligatorios, y campos opcionales `phone`, `email`, `bank` y `clabe`), editar sus datos y **desactivar** o reactivar proveedores (`is_active`).
- **Sin borrado físico:** al eliminar un proveedor desde la bandeja solo se **desactiva** (`is_active = FALSE`) para preservar la integridad histórica de solicitudes y cuadros comparativos; un proveedor inactivo no puede seleccionarse en nuevas compras ni cuadros comparativos.
- **Reporte de Evaluación a Proveedores:** desde la misma bandeja `"Proveedores"`, Recursos Materiales puede consultar la vista previa por periodo y descargar en Excel (`.xlsx`) el *Reporte de Evaluación a Proveedores* (ver [sección 16](#16-reporte-de-evaluación-a-proveedores)).

## 14. Servicios Administrativos ("Revisa") y Reverso de Solicitud

- **Llegada a la bandeja:** cuando Suficiencia aprueba en segunda validación (`APRUEBA_SUFICIENCIA`, en Adjudicación directa) o cuando Recursos Materiales registra el proveedor y el monto final (`APRUEBA_SUFICIENCIA`, en Mostrador, Invitación y Licitación), la solicitud llega a la bandeja de `servicios_administrativos` (único usuario activo con ese rol). Ve las **4 modalidades** ([sección 11.5](#115-registro-final-en-mostrador-invitación-y-licitación-decisión-15-dic-y-18-dic)).
- **Vistas de la bandeja:** muestra **"Por finalizar"** (`APRUEBA_SUFICIENCIA`), **"En proceso"** (`AUTORIZA_ORDEN_COMPRA`) y **"Finalizadas"** (`FINALIZADA`), con acceso al detalle completo de cada solicitud.
- **Detalle completo con estudio en solo lectura:** dentro del detalle de cada solicitud, `servicios_administrativos` visualiza toda la información (cabecera, actividades, productos, montos estimados y montos finales/reales, proveedor adjudicado e historial), incluyendo el **Cuadro Comparativo y/o Anexo Técnico en solo lectura** si la solicitud cuenta con alguno.
- **Acciones `Autorizar orden de compra` y `Finalizar` (decisión 11-dic, actualizada 21-dic):** `servicios_administrativos` no rechaza ni edita la solicitud.
  - **`Autorizar orden de compra`** (solo Adjudicación directa) transiciona `APRUEBA_SUFICIENCIA` → **`AUTORIZA_ORDEN_COMPRA`**; desde ahí Recursos Materiales puede generar y descargar la orden. En Mostrador, Invitación y Licitación se rechaza (`409 InvalidPurchaseTypeForActionError`).
  - **`Finalizar`**: en Adjudicación directa transiciona `AUTORIZA_ORDEN_COMPRA` → **`FINALIZADA`** y solo se habilita cuando la orden ya existe (si no, `409`). En Mostrador, Invitación y Licitación transiciona directamente `APRUEBA_SUFICIENCIA` → **`FINALIZADA`** sin orden de compra. Pide confirmación porque concluye el trámite.
  - Ambas registran la decisión `APROBADO` en `purchase_request_history` y no exigen bloqueos adicionales sobre los datos del proveedor.
- **Reverso de solicitud (vista previa y descarga):** en Adjudicación directa, el reverso (`formato-pagina2-solicitud`) se habilita al solicitante y a Servicios Administrativos en cuanto Recursos Materiales genera la orden de compra (`AUTORIZA_ORDEN_COMPRA`). En Mostrador, Invitación y Licitación, Servicios Administrativos puede consultarlo desde `APRUEBA_SUFICIENCIA` y el solicitante cuando la solicitud está en `FINALIZADA` (ver [sección 14.1](#141-documentos-por-rol-decisión-14-dic)). Incluye los siguientes campos precargados según el instructivo y ejemplo real:

| Campo del formato página 2 | Origen en SIGMAS |
|---|---|
| `Realizar pago a nombre de:` (28) | Nombre del proveedor adjudicado (`awardedProvider.name`) |
| `Importe neto $` (28) | Total de la orden de compra y su `(Cantidad con letra)` debajo. En Mostrador, Invitación y Licitación, `total_amount_final` (`IL-05`) |
| `Banco:` (28) | Banco del proveedor (`awardedProvider.bank`) |
| `Clabe interbancaria:` (28) | CLABE interbancaria del proveedor (`awardedProvider.clabe`) |
| `Correo electrónico para confirmación de transferencia:` (28) | Correo del proveedor (`awardedProvider.email`) |
| `Proveedor:` (30) | Nombre del proveedor adjudicado (`awardedProvider.name`) |
| `Fecha de pedido:` y `Fecha de entrega:` (30) | Fecha de la orden de compra y su fecha de entrega. En Mostrador, Invitación y Licitación, en blanco (`IL-05`) |
| Campo `29` (*Recibí a mi entera satisfacción*), sellos, `No. Factura` y `Fecha de factura` (30) | En blanco para llenado físico/manual |

- **Descarga `.xlsx`:** el solicitante descarga el reverso en cuanto existe la orden de compra, o en `FINALIZADA` en Mostrador, Invitación y Licitación (`GET /purchase-requests/mine/:id/reverse/xlsx`), con la misma distribución que el formato impreso. Ver la [sección 14.1](#141-documentos-por-rol-decisión-14-dic).

### 14.1 Documentos por rol (decisión 14-dic)

| Documento | Descarga (`.xlsx`) | Desde | Solo consulta (vista previa) |
|---|---|---|---|
| Solicitud, página 1 (campos 1–27) | Solicitante | `APRUEBA_SUFICIENCIA`, para recabar firmas (en las 4 modalidades) | Servicios Administrativos |
| Cuadro comparativo | Recursos Materiales | Al guardarlo | Servicios Administrativos |
| Anexo técnico | Recursos Materiales | Al guardarlo | Servicios Administrativos |
| Orden de compra | Recursos Materiales | Al generarla (`AUTORIZA_ORDEN_COMPRA`) | Servicios Administrativos |
| Solicitud, página 2 (reverso, campos 28–30) | Solicitante | Al existir la orden de compra (Adjudicación directa) o en `FINALIZADA` (Mostrador, Invitación y Licitación) | Servicios Administrativos (desde `APRUEBA_SUFICIENCIA` en Mostrador, Invitación y Licitación) |
| Reporte de Evaluación a Proveedores | Recursos Materiales | Desde la bandeja de Proveedores (solicitudes `FINALIZADA` con Cuadro Comparativo en el periodo) | — |
| Reporte RAAS | Recursos Materiales | Desde la opción "Reporte RAAS" (todas las solicitudes creadas en el periodo, [sección 17](#17-reporte-raas-recursos-materiales)) | — |

- La página 1 y la página 2 se descargan **por separado**: la página 1 se imprime y se firma primero; el reverso se imprime después sobre la misma hoja.
- Servicios Administrativos **no descarga** documentos. Ve en solo lectura todos los que existan para la solicitud, según su tipo de compra, porque es quien autoriza y finaliza el trámite.
- Servicios Administrativos consulta la página 1, la orden y el reverso con sus propias rutas (`review/:id/form`, `review/:id/purchase-order` y `review/:id/reverse`). En Adjudicación directa la orden y el reverso aparecen cuando Recursos Materiales genera la orden; en Mostrador, Invitación y Licitación no hay orden y el reverso está disponible desde `APRUEBA_SUFICIENCIA`.
- Ningún archivo incluye logos ni encabezado institucional: dejan un bloque marcado para pegarlos.
- El solicitante ve la página 1 en una vista previa antes de descargarla. La vista previa y el Excel salen de los mismos datos (`buildRequestForm`), con la cabecera en mayúsculas como el formato impreso.
- La página 1 imprime las normas ISO de la solicitud en un recuadro `NORMAS ISO:` (una por renglón) arriba de la justificación, aunque el formato oficial no tenga un campo numerado para ellas (decisión 22-dic).
- La Solicitud (página 1) lleva los 6 recuadros de firma del formato con su cargo; el sistema precarga el nombre del solicitante y del líder de la actividad (con varias filas, el de la primera), y los demás se escriben en el Excel. El Cuadro Comparativo, el Anexo, la Orden de compra y el Reporte de Evaluación a Proveedores conservan el bloque para pegar firmas.

## 15. Orden de compra

### 15.1 Alcance y relación con el flujo

- Recursos Materiales genera **una sola** Orden de compra por solicitud, cuando la solicitud está en `AUTORIZA_ORDEN_COMPRA` (después de que Servicios Administrativos la autoriza). La puede consultar y descargar también en `FINALIZADA`. Solo aplica a la Adjudicación directa; en Mostrador, Invitación y Licitación no hay orden de compra (`IL-03`).
- La orden **se guarda en la base de datos** (`purchase_orders` y `purchase_order_items`). Copia los datos del proveedor y de los renglones, para que la orden emitida no cambie si después se edita el catálogo o la solicitud.
- No cambia el estado de la solicitud.
- No hay formulario largo: el diálogo es la misma vista previa del Excel y solo se capturan los datos que no están en el sistema.
- La página 2 de la Solicitud la descarga el solicitante en cuanto existe la orden (ver [sección 14.1](#141-documentos-por-rol-decisión-14-dic)).

### 15.2 De dónde sale cada dato (campos 1 a 21 del formato oficial)

| Campo | Origen |
|---|---|
| 1 a 5. Proveedor, R.F.C., domicilio, teléfono y correo | Proveedor adjudicado de la solicitud (catálogo de proveedores) |
| 6. Fecha | Día en que se genera la orden |
| 7. No. de procedimiento | Folio de la solicitud (número de control de Recursos Materiales) |
| 8. Domicilio de entrega | Se captura siempre en el diálogo. Se precarga con el de la última orden generada. Máximo 500 caracteres |
| 9. Fecha de entrega | La del Cuadro Comparativo. Si el Cuadro no la tiene, se captura en el diálogo |
| 10 a 15. Renglones | Artículos de la solicitud, en el orden capturado. El precio unitario es la cotización del proveedor adjudicado en el Cuadro Comparativo y no se edita |
| 16 a 20. Importe, IVA, retenciones y total | Montos finales que aprobó Suficiencia |
| 21. Importe con letra | Se calcula del total, por ejemplo `ONCE MIL SETECIENTOS DIECIOCHO PESOS 20/100 M.N.` |

Los importes de los renglones deben sumar el subtotal aprobado. Si el proveedor adjudicado no cotizó algún renglón, la orden no se genera. El precio unitario ya respeta el tope de $999,999.9999 del Cuadro Comparativo (decisión 16-dic y 20-dic).

Las cotizaciones nuevas usan el mismo redondeo a cuatro decimales que las solicitudes. La orden conserva cada importe aprobado si coincide exactamente con el cálculo actual o con el redondeo anterior de la cotización. La suma en diezmilésimas de peso debe coincidir con el subtotal autorizado, sin tolerancia. Las órdenes emitidas permanecen intactas.

### 15.3 Excel (`.xlsx`)

- Igual que el Cuadro Comparativo: **sin logos, encabezado ni firmas**. El archivo deja bloques marcados ("Pegar aquí el encabezado institucional" y "Pegar aquí las firmas") para que Recursos Materiales los pegue.
- Sin fórmulas: todos los importes van como valores.
- Incluye la nota: "Para el procedimiento de pago, es necesario que el presente documento esté aceptado y firmado por el proveedor".
- Junto al importe con letra incluye la frase "La entrega de los bienes y/o servicios se realizará en las instalaciones de ITSOEH" (decisión 15-dic), además del domicilio de entrega capturado en cada orden.

## 16. Reporte de Evaluación a Proveedores

### 16.1 Alcance y relación con el flujo

El **Reporte de Evaluación a Proveedores** permite al Departamento de Recursos Materiales y Servicios consultar en vista previa y descargar en Excel (`.xlsx`) la evaluación de proveedores adjudicados durante un periodo de fechas elegido en el calendario, sin crear una bandeja aparte ni requerir captura manual adicional ni tablas nuevas en base de datos.

- **Acceso y permisos:** Se genera exclusivamente por usuarios activos con el rol **`recursos_materiales`** directamente desde la bandeja **`"Proveedores"`** ([sección 13](#13-proveedores-recursos-materiales)).
- **Selección de periodo:** En la interfaz se define el rango de fechas mediante un calendario (`startDate` y `endDate`, inclusivos y con `startDate <= endDate`), que se formatea en el encabezado del reporte como `PERIODO DEL __ AL __ DEL __`.
- **Qué solicitudes entran al periodo:** Únicamente las solicitudes en estado **`FINALIZADA`** (finalizadas por Servicios Administrativos) cuya fecha de finalización caiga dentro del periodo elegido y que cuenten con un **Cuadro Comparativo** guardado. Esto excluye automáticamente a `COMPRA_MOSTRADOR`, `COMPRA_INVITACION` y `COMPRA_LICITACION`, que no tienen Cuadro Comparativo.
- **Proveedor evaluado y deduplicación:** De cada Cuadro Comparativo se toma únicamente al **proveedor adjudicado** (`awarded_provider_id`). El reporte muestra **una fila por proveedor** en orden alfabético por nombre (`providers.name`); si un mismo proveedor resultó adjudicado en más de una solicitud finalizada dentro del periodo, se toma **su última evaluación** (la de la solicitud con fecha/hora de finalización más reciente; criterio sujeto a cambios a último momento).
- **Origen de los puntajes:** Los 5 criterios (`PRECIO`, `TIEMPO_ENTREGA`, `TIEMPO_RESPUESTA`, `FINANCIAMIENTO`, `GARANTIA`) y el `TOTAL` se toman **tal como están guardados** en el Cuadro Comparativo (`comparative_chart_evaluations.score` en escala `0–9` y `comparative_chart_providers.total_score` en escala `0–45`), sin convertirlos a la escala `1–2` del instructivo en papel.
- **Clasificación del resultado:** Si el puntaje total es **`>= 6`**, el resultado es **`CONFIABLE`**; si es **`<= 5`**, el resultado es **`NO CONFIABLE`** *(umbral sujeto a cambios a último momento; debe mantenerse centralizado en una sola constante de dominio)*.
- **Columnas del reporte:** Respeta las 8 columnas del formato oficial (`PROVEEDORES`, los 5 criterios, `TOTAL` y `RESULTADO`), sin agregar columnas de `Fecha` ni `No. Solicitud` *(sujeto a cambios a último momento)*.
- **Vista previa y descarga `.xlsx`:** La vista previa en pantalla y el archivo Excel (`.xlsx`) se generan a partir de los mismos datos calculados por el servidor. El `.xlsx` omite logos, encabezado institucional y firmas (`ELABORÓ` / `Vo. Bo.`), dejando bloques marcados para pegarlos (misma regla que Cuadro Comparativo, Anexo Técnico y Orden de Compra), y no incluye fórmulas.
- **Descarte explícito:** La clasificación de proveedores (`Críticos` / `Únicos` / `Menores`) **no aplica** al sistema y queda descartada.

### 16.2 Reglas de negocio verificables (EARS)

Leyenda de método de verificación: **T** = Prueba automatizada (`Test`), **A** = Análisis o cálculo (`Analysis`), **I** = Inspección de código/documento (`Inspection`), **D** = Demostración funcional (`Demonstration`).

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `EP-01` | Ubicuo | El sistema debe restringir la consulta, vista previa y descarga del Excel (`.xlsx`) del *Reporte de Evaluación a Proveedores* exclusivamente a usuarios activos con el rol `recursos_materiales`, accediendo desde la bandeja `"Proveedores"`. | `T` | Seguridad / Decisión 14-dic |
| `EP-02` | Si/entonces | Si se solicita el reporte sin `startDate` o `endDate`, con formato distinto a `YYYY-MM-DD`, o con `startDate > endDate`, entonces el sistema debe rechazar la petición con error de validación (`400`). | `T` | Integridad de consulta / Decisión 14-dic |
| `EP-03` | Mientras | Cuando se consulta un periodo válido (`startDate` a `endDate`, inclusivos), el sistema debe incluir únicamente solicitudes en estado `FINALIZADA` cuya fecha de finalización pertenezca al rango y que cuenten con un Cuadro Comparativo guardado (excluyendo `COMPRA_MOSTRADOR` y solicitudes sin Cuadro Comparativo). | `T` | Flujo / Decisión 14-dic |
| `EP-04` | Ubicuo | Por cada solicitud incluida, el sistema debe tomar únicamente la evaluación del proveedor adjudicado (`awarded_provider_id`) en el Cuadro Comparativo, ignorando a los otros dos proveedores cotizados. | `T` | Decisión 14-dic |
| `EP-05` | Donde | Donde un mismo proveedor cuente con dos o más solicitudes finalizadas con Cuadro Comparativo dentro del mismo periodo, el sistema debe mostrar una sola fila para ese proveedor conservando únicamente los puntajes de su evaluación finalizada más reciente. | `T` | Decisión 14-dic |
| `EP-06` | Ubicuo | El sistema debe ordenar las filas del reporte alfabéticamente por el nombre del proveedor (`providers.name`). | `T` | Ejemplo real / Decisión 14-dic |
| `EP-07` | Ubicuo | El sistema debe reportar los 5 criterios (`PRECIO`, `TIEMPO_ENTREGA`, `TIEMPO_RESPUESTA`, `FINANCIAMIENTO`, `GARANTIA`) y el `TOTAL` tal como están guardados en el Cuadro Comparativo (`0–9` por criterio y `0–45` en total), sin transformarlos a escala `1–2`. | `T` | Decisión 14-dic |
| `EP-08` | Ubicuo | El sistema debe calcular el resultado como `CONFIABLE` cuando `total >= 6` y `NO CONFIABLE` cuando `total <= 5`, manteniendo el umbral en una única constante de negocio. | `T` | Decisión 14-dic |
| `EP-09` | Si/entonces | Si no existen solicitudes `FINALIZADA` con Cuadro Comparativo dentro del periodo consultado, entonces el sistema debe responder con éxito devolviendo la lista de filas vacía (y generar el `.xlsx` sin filas de datos) sin lanzar error. | `T` | Usabilidad / Decisión 14-dic |
| `EP-10` | Ubicuo | La vista previa JSON y el archivo Excel (`.xlsx`) deben construirse a partir de los mismos datos y mostrar exactamente las 8 columnas del formato oficial (sin `Fecha` ni `No. Solicitud`). | `I` | Consistencia / Sec. 14.1 |
| `EP-11` | Ubicuo | El archivo Excel (`.xlsx`) del reporte no debe incluir logos, encabezado institucional, nombres/firmas físicas (`ELABORÓ`, `Vo. Bo.`) ni fórmulas; debe dejar bloques marcados para que Recursos Materiales pegue encabezado y firmas. | `I` | Decisión 14-dic / `CC-30` |

### 16.3 Trazabilidad contra el formato oficial (campos 1–5)

| Campo del formato oficial | Nombre en el instructivo | Origen en SIGMAS / salida Excel (`.xlsx`) | Regla |
|---|---|---|---|
| `1` | Periodo de evaluación | `PERIODO DEL __ AL __ DEL __` formado con `startDate` y `endDate` del calendario | `EP-02`, `EP-10` |
| `2` | Proveedores | `providers.name` del proveedor adjudicado (`awarded_provider_id`), 1 fila por proveedor en orden alfabético | `EP-04`, `EP-05`, `EP-06` |
| `3` | Valores de los 5 criterios (`Precio`, `Tiempo de entrega`, `Tiempo de respuesta`, `Financiamiento`, `Garantía`) | `comparative_chart_evaluations.score` (`0–9`) de la última solicitud `FINALIZADA` del proveedor en el periodo | `EP-03`, `EP-05`, `EP-07` |
| `4` | Total | `comparative_chart_providers.total_score` (`0–45`) guardado en el Cuadro Comparativo | `EP-07` |
| `5` | Resultado | `CONFIABLE` (`total >= 6`) o `NO CONFIABLE` (`total <= 5`) | `EP-08` |
| Pie | `ELABORÓ` / `Vo. Bo.` | **Excluidos del Excel (`.xlsx`).** El archivo deja un bloque marcado para pegar firmas | `EP-11` |

## 17. Reporte RAAS (Recursos Materiales)

### 17.1 Alcance y relación con el flujo

El **RAAS** es el registro trimestral que lleva Recursos Materiales con todas las solicitudes de compra. El sistema muestra las solicitudes del periodo en la bandeja **Reporte RAAS** y genera el Excel (`.xlsx`) de una hoja trimestral. Las columnas que el sistema ya conoce se llenan solas. Las demás (clave presupuestal salvo el año, oficio, contrato, factura, entregas, anticipo, póliza y fecha del pago, cuenta bancaria del ITSOEH, penalizaciones, garantías y las casillas de comprometido, devengado y pagado) las captura Recursos Materiales en el sistema, por solicitud, con **"Agregar información"** ([17.4](#174-datos-que-captura-recursos-materiales)). Se guardan en la tabla `raas_entries` y el Excel sale con todo (decisión 17-dic).

- **Acceso y permisos:** solo usuarios activos con el rol **`recursos_materiales`**, desde la opción "Reporte RAAS" de su menú.
- **Selección de periodo:** igual que el Reporte de Evaluación a Proveedores ([sección 16](#16-reporte-de-evaluación-a-proveedores)): `startDate` y `endDate` inclusivos, con `startDate <= endDate`. La validación es la misma para los dos reportes (`src/business/report-period.ts`) y responde mensajes claros ("La fecha inicial no puede ser posterior a la fecha final.").
- **Qué solicitudes entran:** **todas**, en cualquier estado, cuya fecha de creación (en la hora de México) caiga en el periodo. Un subfolio usa la fecha de su solicitud original. Se ordenan por folio y subfolio.
- **Una fila por solicitud o subfolio.**
- **Monto final:** el proveedor contratado, su RFC, correo y domicilio fiscal, el monto del contrato, los montos por fuente, la retención de ISR, el monto a pagar y el subtotal y monto del pago se llenan solo cuando la solicitud ya tiene monto final (`total_amount_final > 0`). Nunca se usa el monto estimado.
- **Excel idéntico al RAAS:** 81 columnas (A a CC): las del RAAS sin `Completo` ni `Fecha de entrega a Planeación` y con `SUBTOTAL` en PAGO (decisión 20-dic), el encabezado de 3 renglones con sus textos, colores, combinaciones, anchos y rotación, y el filtro en el renglón 3. Los datos van en Calibri 11, sin colores; los colores de las filas los pone Recursos Materiales a mano. Los bordes que en el archivo original quedaron incompletos salen cerrados. La hoja se llama como el trimestre (`ENE-MAR`, `ABR-JUN`, `JUL-SEPT`, `OCT-DIC`) cuando el periodo es uno exacto; si no, se llama `RAAS`. El archivo se llama `RAAS_{startDate}_{endDate}.xlsx`.
- **Vista previa antes de descargar:** el botón "Vista previa" muestra la hoja tal como saldrá en el Excel (encabezado, colores y las 81 columnas) y desde ahí se descarga. Se pide cada vez que se abre, así que incluye lo último que se capturó. La arma el mismo código que el Excel (decisión 17-dic).
- **Solo se genera la hoja trimestral:** las hojas SIPC mensuales y las hojas de trabajo `Hoja1` y `Hoja2` del archivo original no se generan (decisión 17-dic).

### 17.2 Reglas de negocio verificables (EARS)

| ID | Patrón EARS | Regla | Verif. | Origen |
|---|---|---|---|---|
| `RA-01` | Ubicuo | El sistema debe restringir la bandeja, la captura, la vista previa y la descarga del RAAS a usuarios activos con el rol `recursos_materiales`. | `T` | Seguridad / Decisión 16-dic |
| `RA-02` | Si/entonces | Si falta `startDate` o `endDate`, si no son fechas válidas o si `startDate > endDate`, entonces el sistema debe responder `400` con un mensaje entendible para el usuario. | `T` | Decisión 16-dic |
| `RA-03` | Ubicuo | El sistema debe incluir todas las solicitudes, en cualquier estado, cuya fecha de creación caiga en el periodo, tomando para un subfolio la fecha de su solicitud original. | `T` | Decisión 16-dic |
| `RA-04` | Ubicuo | Las columnas `A` (ESTATUS) e `AI` (CONCEPTO DEL CONTRATO) deben llevar las descripciones de los productos, en el orden capturado y separadas por `; `. | `T` | Decisión 16-dic |
| `RA-05` | Ubicuo | La columna `C` (MES) debe llevar el mes de la solicitud en mayúsculas (`ENERO`…) y la `B` (AÑO), su año. Recursos Materiales puede cambiar el mes en el Excel. | `T` | Decisión 16-dic |
| `RA-06` | Ubicuo | La columna `AG` (MODALIDAD) debe ser `Ad` para Mostrador y Adjudicación directa, `ICTP` para Invitación y `LP` para Licitación; la letra I, N o E de la licitación se agrega fuera del sistema. | `T` | Decisión 16-dic |
| `RA-07` | Ubicuo | Las columnas `S`, `T` y `U` (unidad administrativa, componente y actividad) deben llevar la clave cuando la solicitud tiene una sola y `VARIOS` cuando tiene más de una. | `T` | `CC-08` / Decisión 16-dic |
| `RA-08` | Ubicuo | La columna `W` (PRESUPUESTO) debe usar los nombres del RAAS (`Federal/Fiscal`, `Federal`, `Fiscal`, `Ingresos Propios`), en ese orden y separados por `/`. | `T` | Decisión 16-dic |
| `RA-09` | Ubicuo | Los montos por fuente (`AT` FEDERAL, `AU` FISCAL, `AV` INGRESOS PROPIOS) deben salir de `request_components.final_amount`. El monto de la fuente Federal/Fiscal (`25/11`) se divide a la mitad entre Federal y Fiscal y la unidad mínima impar (`$0.0001`) va a Fiscal. | `T` | Decisión 16-dic / 20-dic |
| `RA-10` | Mientras | Mientras la solicitud no tenga monto final, el sistema debe dejar vacíos el proveedor contratado, sus datos, los montos por fuente, la retención de ISR, el monto del contrato, el monto a pagar y el subtotal y monto del pago. | `T` | Decisión 16-dic / 20-dic |
| `RA-11` | Ubicuo | La investigación de mercado (`X` a `AF`) debe llevar hasta 3 proveedores del Cuadro Comparativo en el orden de su posición. En Mostrador, el proveedor 1 es el adjudicado con el monto final. Sin Cuadro Comparativo, las columnas quedan vacías. | `T` | Decisión 16-dic |
| `RA-12` | Ubicuo | La bandeja y el Excel deben construirse con los mismos datos, y el Excel debe reproducir el encabezado de la hoja trimestral del RAAS. | `I` | Decisión 16-dic |
| `RA-13` | Ubicuo | El sistema debe permitir capturar los 32 campos manuales de cualquier solicitud del RAAS, en cualquier estado, y guardar una sola captura por solicitud. | `T` | Decisión 17-dic |
| `RA-14` | Si/entonces | Si un campo capturado no cumple su tipo (fecha `AAAA-MM-DD`, importe entre $0.00 y $9,999,999,999.9999 con máximo 4 decimales, porcentaje entre 0 y 100 con máximo 2 decimales, método de pago `PPD` o `PUE`, texto de hasta 255 caracteres, casilla verdadero o falso) o no pertenece al RAAS, entonces el sistema debe responder `400` con el nombre del campo. | `T` | Decisión 17-dic |
| `RA-14a` | Si/entonces | Si se capturan las dos fechas de vigencia y el término (`M`) es anterior al inicio (`L`), entonces el sistema debe responder `400` ("Término de vigencia no puede ser anterior a Inicio de vigencia."). Con una sola fecha capturada no se compara. | `T` | Revisión 23-dic |
| `RA-15` | Ubicuo | Al guardar, el sistema debe reemplazar la captura completa de la solicitud; un campo vacío se guarda como vacío (`NULL`) y una casilla sin marcar, como no marcada. | `T` | Decisión 17-dic / 20-dic |
| `RA-16` | Ubicuo | El Excel debe escribir cada dato capturado en su columna con el formato de su tipo, y la bandeja debe indicar cuántos de los 29 campos que no son casilla faltan por capturar. Las casillas marcadas se escriben como `√` y las no marcadas quedan en blanco. | `T` | Decisión 17-dic / 20-dic |
| `RA-17` | Ubicuo | La vista previa debe mostrar los mismos encabezados, columnas y valores que el Excel del mismo periodo, con los datos guardados al momento de abrirla. | `T` | Decisión 17-dic |

### 17.3 De dónde sale cada columna

Las columnas que no aparecen aquí son las que captura Recursos Materiales ([17.4](#174-datos-que-captura-recursos-materiales)).

| Columna | Encabezado | Origen |
|---|---|---|
| `A` / `AI` | ESTATUS / CONCEPTO DEL CONTRATO | `product_items.description`, separadas por `; ` |
| `B` / `C` | AÑO / MES | Fecha de creación de la solicitud (o de su original) |
| `O` / `AH` | FOLIO / NÚMERO DE PROCEDIMIENTO | `purchase_requests.folio` |
| `P` | FECHA | Fecha de creación de la solicitud (o de su original) |
| `Q` | NOMBRE DEL SOLICITANTE | Título, nombre y apellidos del solicitante |
| `R` | ÁREA SOLICITANTE | Departamento de la solicitud |
| `S` / `T` / `U` | UNIDAD ADMVA. / COMPONENTE / ACTIVIDAD | Claves de `administrative_units`, `components` y `activities` (`VARIOS` si hay más de una) |
| `V` | PARTIDA | Claves de `budget_items` de los productos, sin repetir, separadas por `, ` |
| `W` | PRESUPUESTO | Fuentes de financiamiento (`RA-08`) |
| `X` a `AF` | INVESTIGACIÓN DE MERCADO | Nombre, RFC y total de cada proveedor del Cuadro Comparativo (`RA-11`) |
| `AG` | MODALIDAD | `purchase_type` (`RA-06`) |
| `AJ` / `AK` / `AN` | PROVEEDOR CONTRATADO / RFC / CORREO | Proveedor adjudicado (`RA-10`) |
| `AM` | FECHA DE ENTREGA | Fecha de entrega de la orden de compra; si no hay, la del Cuadro Comparativo |
| `AS` / `AX` / `BF` | MONTO DEL CONTRATO / MONTO A PAGAR / MONTO del pago | `total_amount_final` (`RA-10`) |
| `AT` / `AU` / `AV` | FEDERAL / FISCAL / INGRESOS PROPIOS | `RA-09` |
| `AW` | RETENCIÓN DE ISR | `final_retention_isr` (`RA-10`) |
| `BE` | SUBTOTAL del pago | `final_subtotal` (`RA-10`) |
| `BQ` a `CC` | DOMICILIO FISCAL | Las 13 columnas `tax_*` del proveedor adjudicado (`RA-10`) |

### 17.4 Datos que captura Recursos Materiales

Se capturan en el panel "Agregar información" de la bandeja RAAS y se guardan en `raas_entries` (una fila por solicitud). El catálogo de campos, con su columna y su tipo, está en `src/business/raas-entry.ts`.

| Sección | Columnas | Tipo |
|---|---|---|
| Clave presupuestal | `D` RM, `E` UP, `F` Rubro, `G` Objeto del gasto, `H` Proyecto | Texto |
| Contrato | `I` Oficio de autorización, `J` Número de contrato, `N` Representante legal | Texto |
| Contrato | `K` Fecha, `L` Inicio de vigencia, `M` Término de vigencia, `AZ` Fecha de contrato, `BA` Fecha de vencimiento | Fecha |
| Factura | `AL` Método de pago | `PPD` o `PUE` |
| Factura | `AP` Folio factura, `AQ` Número factura, `AR` Folio fiscal | Texto |
| Factura | `AO` Fecha factura | Fecha |
| Entregas | `AY` Entrega a Recursos Financieros, `BB` Entrega del bien o servicio | Fecha |
| Anticipo y pago | `BC` Monto de anticipo | Importe |
| Anticipo y pago | `BD` Póliza, `BH` Cuenta bancaria del ITSOEH (no la del proveedor; texto libre) | Texto |
| Anticipo y pago | `BG` Fecha del pago | Fecha |
| Penalización y garantías | `BI` Penalización % | Porcentaje |
| Penalización y garantías | `BJ` Penalización $, `BK` Anticipo, `BL` Vicios ocultos, `BM` Cumplimiento de contrato | Importe |
| Presupuesto | `BN` Comprometido, `BO` Devengado, `BP` Pagado | Casilla (`√` si está marcada; sin marcar es que aún no y no cuenta como faltante) |

## 18. Pendientes por definir

1. Recursos materiales: el Cuadro Comparativo ([sección 10](#10-cuadro-comparativo-adjudicación-directa)), el Anexo Técnico ([sección 11](#11-anexo-técnico-invitación-y-licitación)), el registro final de proveedor, subtotal e IVA para Mostrador, Invitación y Licitación ([sección 11.5](#115-registro-final-en-mostrador-invitación-y-licitación-decisión-15-dic-y-18-dic)), la segmentación en subfolios con reparto presupuestal ([sección 5.3](#53-segmentación-de-solicitudes)), el rechazo previo a 2ª Suficiencia ([sección 5.2](#52-rechazos)) y la gestión de proveedores ([sección 13](#13-proveedores-recursos-materiales)) ya están definidos e implementados. Sigue pendiente:
   - Cómo se asigna cada solicitud a una persona dentro del área y si existe un caso "sin proveedor".
   - Estructura vigente de bandejas de Recursos Materiales:

     | Bandeja | Contenido |
     |---|---|
     | Panel principal | Solicitudes sin clasificar (`AUTORIZA_SUFICIENCIA` con `purchase_type = NULL`) y activas en revisión (sin finalizadas ni rechazadas), priorizando las sin clasificar |
     | Adjudicación de mostrador | `EN_REVISION_RECURSOS` + `COMPRA_MOSTRADOR` |
     | Adjudicación directa | `EN_REVISION_RECURSOS` + `COMPRA_ADJ_DIRECTA` |
     | Licitaciones e invitaciones | `EN_REVISION_RECURSOS` + `COMPRA_LICITACION` o `COMPRA_INVITACION` |
     | Cuadro comparativo | Bandeja de cuadros comparativos guardados |
     | Anexo técnico | Bandeja de anexos técnicos guardados |
     | Proveedores | Catálogo CRUD de proveedores (alta, edición y desactivación) |
     | Historial | Histórico completo de Recursos Materiales con pestañas y filtro de estado |

   - Recorrido confirmado para clasificación y estudio:
     1. Al elegir el tipo de compra desde el Panel principal (`AUTORIZA_SUFICIENCIA`), la solicitud pasa automáticamente a `EN_REVISION_RECURSOS` y entra a la bandeja de su tipo (pudiendo cambiar de tipo mientras no tenga Cuadro Comparativo ni Anexo Técnico guardado, o segmentarse en cualquier momento en `EN_REVISION_RECURSOS`).
     2. Antes de enviar a 2ª revisión de Suficiencia (o registrar proveedor y monto final en Mostrador, Invitación y Licitación), Recursos Materiales puede rechazar la solicitud (`RECHAZA_RECURSOS`) regresándola al solicitante (eliminando Cuadro/Anexo si existen).
     3. En Adjudicación directa, al terminar el estudio y confirmar el envío, pasa a `PENDIENTE_APROBACION_SUFICIENCIA`, sale de la bandeja de su tipo y aparece en la 2ª validación de Suficiencia con su monto final actualizado.
     4. Cuando Suficiencia la aprueba (`APRUEBA_SUFICIENCIA`), pasa a Servicios Administrativos ("Revisa") y aparece en Aprobadas en Suficiencia y Recursos Materiales; Revisa autoriza la orden de compra (`AUTORIZA_ORDEN_COMPRA`), Recursos Materiales la genera ([sección 15](#15-orden-de-compra)) y, con la orden ya generada, Revisa la finaliza (`FINALIZADA`). En Mostrador, Invitación y Licitación, Revisa la finaliza directamente desde `APRUEBA_SUFICIENCIA` sin orden de compra.
2. **Reporte de Evaluación a Proveedores:** ya quedó definido en la [sección 16](#16-reporte-de-evaluación-a-proveedores) (backend y frontend implementados). La clasificación `Críticos` / `Únicos` / `Menores` queda descartada porque no aplica al sistema. El CRUD sobre las columnas actuales de proveedores ya quedó definido en la [sección 13](#13-proveedores-recursos-materiales).
3. **Frente oficial de la solicitud:** la Orden de compra (ver [sección 15](#15-orden-de-compra)), el frente de la Solicitud de Materiales y/o Servicios (campos 1–27) y el reverso (campos 28–30) ya se generan. Sigue por definir si el sistema captura los campos de llenado posterior (factura y recepción a entera satisfacción); por ahora quedan en blanco para llenado manual.
4. **Solicitudes con varios componentes, actividades o fuentes de financiamiento:** ya implementado en backend y frontend (el solicitante distribuye los montos estimados al crear/reenviar, Recursos Materiales reparte los montos finales o al segmentar, y el Anexo Técnico permite asignar o dividir partidas entre distribuciones). En la Solicitud impresa y el Cuadro Comparativo con varias filas, la cabecera muestra `VARIOS` y el firmante del líder muestra el primer registro guardado.
5. ✅ Admin (resuelto):
   - Ver qué actividades y componentes ya tienen líder, y quién es: el front lo arma con `GET /api/v1/users` y `GET /api/v1/invitations` (`utils/ocupantes.js`) y lo muestra en el formulario de invitación y en los diálogos de liderazgo.
   - Revocar roles: `DELETE /api/v1/users/:id/roles/:roleCode`.
   - Reasignar un líder con solicitudes en curso: se permite con el relevo de líder (ver [sección 5.1](#51-aprobación-de-líderes)).
6. Líder que nunca responde (timeouts).
