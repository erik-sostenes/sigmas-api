# Gestión de usuarios de Super Admin en SIGMAS

Reglas acordadas para ampliar la pantalla **Usuarios y roles**. La implementación queda pendiente de autorización explícita.

## Ficha del usuario

1. **Solo Super Admin** podrá editar la ficha, desactivar y reactivar cuentas desde **Usuarios y roles**.
2. **La edición se guarda con la ficha completa.** Nombre, apellidos, puesto y departamento son obligatorios. El departamento se puede cambiar y debe existir en el catálogo. La persona debe conservar al menos un rol válido.
3. **El correo de inicio de sesión de Clerk es de solo lectura.**
4. **Los roles determinan las asignaciones.** Si algún rol requiere componente o actividades, deben seleccionarse. Las asignaciones enviadas reemplazan a las anteriores. Si ningún rol las requiere, se envían `componentId: null` y `activityIds: []` para vaciarlas.

## Revisiones pendientes

5. **Si una persona tiene una revisión pendiente a su cargo, SIGMAS impide desactivarla o cambiar su selección de roles** hasta que la atienda. Esta regla aplica a cualquier rol. En Suficiencia Presupuestal cuentan tanto la primera como la segunda validación.
6. **Si conserva sus roles, puede editar los demás datos de la ficha.** Un cambio de componente o actividades se bloquea si haría que la persona pierda acceso a una revisión que tiene asignada.
7. **En RMyS, una revisión sin asignar en la bandeja compartida permite el cambio** siempre que quede otra persona activa que pueda atenderla. Si ya está asignada a la persona, aplica la regla de revisiones pendientes a su cargo.

## Cobertura de roles y estado de las cuentas

8. **Debe quedar al menos una persona activa en RMyS, Suficiencia Presupuestal y Servicios Administrativos («Revisa»)**, aunque no haya revisiones pendientes. Los tres roles pueden tener varias personas activas.
9. **La baja se hace por desactivación.** Se conservan la cuenta, sus asignaciones y el historial de solicitudes. SIGMAS bloquea el acceso de la cuenta desactivada aunque su sesión de Clerk siga abierta. La cuenta se puede reactivar.

## MariaDB y Clerk

10. **MariaDB guarda la ficha y controla el acceso.** Al editar, SIGMAS guarda primero en MariaDB y después actualiza la metadata pública del mismo usuario en Clerk. Si Clerk falla, la edición queda guardada y el panel indica que la sincronización está pendiente de reintento.
11. **La invitación sigue el flujo actual.** SIGMAS guarda primero la invitación pendiente en MariaDB, luego la envía a Clerk con su metadata pública y, cuando la persona completa el registro, crea el usuario a partir de la invitación guardada.

## Relevo de titulares

Toda solicitud que ya espera la decisión de Suficiencia Presupuestal o Servicios Administrativos («Revisa») bloquea el relevo del titular activo hasta que la atienda, aunque la solicitud no guarde su ID. En Suficiencia cuentan ambas validaciones. Las solicitudes que aún estén en una etapa anterior llegarán a quien sea titular cuando les toque esa revisión.

El reemplazo debe tener una cuenta activa. SIGMAS retira el rol a la persona saliente y lo asigna a la entrante en una sola operación. El historial conserva quién tomó cada decisión.
