import { InvalidProviderFieldError } from './provider.errors';

export const TAX_ADDRESS_KEYS = [
  'tipo_vialidad',
  'calle',
  'numero_exterior',
  'numero_interior',
  'tipo_asentamiento',
  'colonia',
  'clave_localidad',
  'localidad',
  'clave_municipio',
  'municipio',
  'clave_entidad_federativa',
  'entidad_federativa',
  'codigo_postal',
] as const;

export type TaxAddressKey = (typeof TAX_ADDRESS_KEYS)[number];
export type ProviderTaxAddress = Partial<Record<TaxAddressKey, string | null>>;

export interface Provider {
  id: number;
  rfc: string;
  name: string;
  isActive: boolean;
  phone: string | null;
  email: string | null;
  bank: string | null;
  clabe: string | null;
  taxAddress: ProviderTaxAddress | null;
}

export interface CreateProviderInput {
  rfc: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  bank?: string | null;
  clabe?: string | null;
  taxAddress?: ProviderTaxAddress | null;
}

export interface UpdateProviderInput {
  rfc?: string;
  name?: string;
  isActive?: boolean;
  phone?: string | null;
  email?: string | null;
  bank?: string | null;
  clabe?: string | null;
  taxAddress?: ProviderTaxAddress | null;
}

export function normalizeRfc(raw: string): string {
  const normalized = raw.trim().toUpperCase();
  if (!/^[A-ZÑ&0-9]{12,13}$/.test(normalized)) {
    throw new InvalidProviderFieldError(
      'rfc',
      'debe tener 12 o 13 caracteres alfanuméricos sin espacios',
    );
  }
  return normalized;
}

export function normalizeRequiredName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new InvalidProviderFieldError('name', 'es obligatorio');
  }
  if (trimmed.length > 255) {
    throw new InvalidProviderFieldError(
      'name',
      'no puede exceder 255 caracteres',
    );
  }
  return trimmed;
}

export function normalizeOptionalText(
  raw: string | null | undefined,
  maxLength: number,
  field: string,
): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw new InvalidProviderFieldError(
      field,
      `no puede exceder ${maxLength} caracteres`,
    );
  }
  return trimmed;
}

// Domicilio fiscal en una sola línea, sin las claves numéricas. Sigue el
// mismo orden que formatTaxAddress del front.
export function formatTaxAddress(
  taxAddress: ProviderTaxAddress | null,
): string | null {
  if (!taxAddress) return null;
  const join = (parts: (string | null | undefined)[], separator: string) =>
    parts.filter(Boolean).join(separator);
  const text = join(
    [
      join([taxAddress.tipo_vialidad, taxAddress.calle], ' '),
      taxAddress.numero_exterior ? `#${taxAddress.numero_exterior}` : '',
      taxAddress.numero_interior ? `Int. ${taxAddress.numero_interior}` : '',
      join([taxAddress.tipo_asentamiento, taxAddress.colonia], ' '),
      taxAddress.codigo_postal ? `C.P. ${taxAddress.codigo_postal}` : '',
      join(
        [
          taxAddress.localidad,
          taxAddress.municipio,
          taxAddress.entidad_federativa,
        ],
        ', ',
      ),
    ],
    ', ',
  );
  return text || null;
}

export function normalizeTaxAddress(
  raw: ProviderTaxAddress | null | undefined,
): ProviderTaxAddress | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;

  const cleaned: ProviderTaxAddress = {};
  let hasContent = false;
  for (const key of TAX_ADDRESS_KEYS) {
    const val = raw[key];
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed) {
        cleaned[key] = trimmed;
        hasContent = true;
      }
    }
  }
  return hasContent ? cleaned : null;
}

// El domicilio fiscal es obligatorio y completo: los 13 campos con texto.
export function normalizeRequiredTaxAddress(
  raw: ProviderTaxAddress | null | undefined,
): ProviderTaxAddress {
  const normalized = normalizeTaxAddress(raw);
  if (!normalized) {
    throw new InvalidProviderFieldError('taxAddress', 'es obligatorio');
  }
  const missing = TAX_ADDRESS_KEYS.find((key) => !normalized[key]);
  if (missing) {
    throw new InvalidProviderFieldError(
      `taxAddress.${missing}`,
      'es obligatorio',
    );
  }
  return normalized;
}
