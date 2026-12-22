// Códigos de la tabla roles. Son identificadores fijos: nunca se cambian en la BD.
// Reglas de cada rol: docs/BUSINESS_RULES.md (sección 1).
export const ROLE = {
  SOLICITANTE: 'solicitante',
  LIDER_ACTIVIDAD: 'lider_actividad',
  LIDER_COMPONENTE: 'lider_componente',
  SUFICIENCIA_PRESUPUESTAL: 'suficiencia_presupuestal',
  RECURSOS_MATERIALES: 'recursos_materiales',
  SERVICIOS_ADMINISTRATIVOS: 'servicios_administrativos',
  SUPER_ADMIN: 'super_admin',
} as const;

export type RoleCode = (typeof ROLE)[keyof typeof ROLE];

export type TransferableRoleCode =
  typeof ROLE.SUFICIENCIA_PRESUPUESTAL | typeof ROLE.SERVICIOS_ADMINISTRATIVOS;

// Roles que solo puede tener una persona a la vez (BUSINESS_RULES sección 1).
export const SINGLE_HOLDER_ROLES: readonly string[] = [
  ROLE.SUFICIENCIA_PRESUPUESTAL,
  ROLE.SERVICIOS_ADMINISTRATIVOS,
];

export const EDITABLE_USER_ROLE = {
  SOLICITANTE: ROLE.SOLICITANTE,
  RECURSOS_MATERIALES: ROLE.RECURSOS_MATERIALES,
} as const;

export type EditableRoleCode =
  (typeof EDITABLE_USER_ROLE)[keyof typeof EDITABLE_USER_ROLE];
