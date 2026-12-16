import type {
  CreateProviderInput,
  Provider,
  UpdateProviderInput,
} from './provider.model';
import type {
  ProviderEvaluationReport,
  ProviderEvaluationSourceRow,
} from './provider-evaluation-report';
import type { ReportPeriod } from './report-period';

export interface ListProvidersFilter {
  activeOnly?: boolean;
  search?: string;
}

export abstract class ProviderLogicI {
  abstract getProviders(filter?: ListProvidersFilter): Promise<Provider[]>;
  abstract getProviderById(id: number): Promise<Provider>;
  abstract createProvider(input: CreateProviderInput): Promise<Provider>;
  abstract updateProvider(
    id: number,
    input: UpdateProviderInput,
  ): Promise<Provider>;
  abstract getEvaluationReport(
    period: ReportPeriod,
  ): Promise<ProviderEvaluationReport>;
}

export abstract class ProviderRepositoryI {
  abstract findAll(filter?: ListProvidersFilter): Promise<Provider[]>;
  abstract findById(id: number): Promise<Provider | null>;
  abstract findActiveByIds(ids: number[]): Promise<Provider[]>;
  abstract findActiveById(id: number): Promise<Provider | null>;
  abstract create(input: CreateProviderInput): Promise<Provider>;
  abstract update(
    id: number,
    input: UpdateProviderInput,
  ): Promise<Provider | null>;
  abstract findEvaluationReportRows(
    period: ReportPeriod,
  ): Promise<ProviderEvaluationSourceRow[]>;
}
