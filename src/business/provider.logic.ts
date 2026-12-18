import { Injectable } from '@nestjs/common';
import {
  type CreateProviderInput,
  type Provider,
  type UpdateProviderInput,
  normalizeOptionalText,
  normalizeRequiredName,
  normalizeRfc,
  normalizeRequiredTaxAddress,
} from './provider.model';
import {
  buildProviderEvaluationReport,
  type ProviderEvaluationReport,
} from './provider-evaluation-report';
import { validateReportPeriod, type ReportPeriod } from './report-period';
import { ProviderNotFoundError } from './provider.errors';
import {
  type ListProvidersFilter,
  ProviderLogicI,
  ProviderRepositoryI,
} from './provider.ports';

@Injectable()
export class ProviderLogic implements ProviderLogicI {
  constructor(private readonly providerRepository: ProviderRepositoryI) {}

  async getProviders(filter?: ListProvidersFilter): Promise<Provider[]> {
    return await this.providerRepository.findAll(filter);
  }

  async getProviderById(id: number): Promise<Provider> {
    const provider = await this.providerRepository.findById(id);
    if (!provider) {
      throw new ProviderNotFoundError(id);
    }
    return provider;
  }

  async createProvider(input: CreateProviderInput): Promise<Provider> {
    const normalized: CreateProviderInput = {
      rfc: normalizeRfc(input.rfc),
      name: normalizeRequiredName(input.name),
      phone: normalizeOptionalText(input.phone, 25, 'phone') ?? null,
      email: normalizeOptionalText(input.email, 254, 'email') ?? null,
      bank: normalizeOptionalText(input.bank, 100, 'bank') ?? null,
      clabe: normalizeOptionalText(input.clabe, 25, 'clabe') ?? null,
      taxAddress: normalizeRequiredTaxAddress(input.taxAddress),
    };

    return await this.providerRepository.create(normalized);
  }

  async updateProvider(
    id: number,
    input: UpdateProviderInput,
  ): Promise<Provider> {
    const normalized: UpdateProviderInput = {
      rfc: input.rfc !== undefined ? normalizeRfc(input.rfc) : undefined,
      name:
        input.name !== undefined
          ? normalizeRequiredName(input.name)
          : undefined,
      isActive: input.isActive,
      phone: normalizeOptionalText(input.phone, 25, 'phone'),
      email: normalizeOptionalText(input.email, 254, 'email'),
      bank: normalizeOptionalText(input.bank, 100, 'bank'),
      clabe: normalizeOptionalText(input.clabe, 25, 'clabe'),
      taxAddress:
        input.taxAddress !== undefined
          ? normalizeRequiredTaxAddress(input.taxAddress)
          : undefined,
    };

    const updated = await this.providerRepository.update(id, normalized);
    if (!updated) {
      throw new ProviderNotFoundError(id);
    }
    return updated;
  }

  async getEvaluationReport(
    period: ReportPeriod,
  ): Promise<ProviderEvaluationReport> {
    const normalizedPeriod = validateReportPeriod(period);
    const sourceRows =
      await this.providerRepository.findEvaluationReportRows(normalizedPeriod);
    return buildProviderEvaluationReport(normalizedPeriod, sourceRows);
  }
}
