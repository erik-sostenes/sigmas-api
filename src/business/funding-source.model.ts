export interface FundingSource {
  id: number;
  code: string;
  name: string;
}

// Claves del catálogo funding_sources (db/inserts.sql).
export const FUNDING_SOURCE_CODE = {
  FISCAL: '11',
  OWN_INCOME: '14',
  FEDERAL: '25',
  FEDERAL_FISCAL: '25/11',
} as const;
