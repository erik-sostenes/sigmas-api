import { Injectable } from '@nestjs/common';
import { INBOX_STAGES } from './purchase-request.stages';
import { validateReportPeriod } from './report-period';
import { InvalidReportPeriodError } from './report-period.errors';
import {
  TechnicalAnnexNotFoundError,
  TechnicalAnnexValidationError,
} from './technical-annex.errors';
import {
  TechnicalAnnexLogicI,
  TechnicalAnnexRepositoryI,
  type ConsolidatedTechnicalAnnexView,
  type ListTechnicalAnnexesQuery,
  type PaginatedTechnicalAnnexes,
  type SaveTechnicalAnnexInput,
  type TechnicalAnnexDetailView,
  type UpdateTechnicalAnnexInput,
} from './technical-annex.ports';

@Injectable()
export class TechnicalAnnexLogic implements TechnicalAnnexLogicI {
  constructor(
    private readonly technicalAnnexRepository: TechnicalAnnexRepositoryI,
  ) {}

  async list(
    query: ListTechnicalAnnexesQuery,
  ): Promise<PaginatedTechnicalAnnexes> {
    let startDate: string | undefined;
    let endDate: string | undefined;

    if (query.startDate || query.endDate) {
      if (!query.startDate || !query.endDate) {
        throw new TechnicalAnnexValidationError(
          'Debes enviar fecha inicial y fecha final juntas para filtrar por periodo.',
        );
      }
      try {
        const period = validateReportPeriod({
          startDate: query.startDate,
          endDate: query.endDate,
        });
        startDate = period.startDate;
        endDate = period.endDate;
      } catch (error) {
        if (error instanceof InvalidReportPeriodError) {
          throw new TechnicalAnnexValidationError(error.message);
        }
        throw error;
      }
    }

    return await this.technicalAnnexRepository.list({
      status: query.status,
      statusGroup: query.statusGroup
        ? INBOX_STAGES.resources[query.statusGroup]
        : undefined,
      search: query.search,
      startDate,
      endDate,
      page: query.page,
      limit: query.limit,
      stages: INBOX_STAGES.resources,
    });
  }

  async getById(
    id: string,
    viewerId: string,
    inbox: 'resources' | 'review' = 'resources',
  ): Promise<TechnicalAnnexDetailView> {
    const annex = await this.technicalAnnexRepository.findById(
      id,
      viewerId,
      inbox,
    );
    if (!annex) {
      throw new TechnicalAnnexNotFoundError(id);
    }
    return annex;
  }

  async getConsolidated(
    ids: string[],
    viewerId: string,
  ): Promise<ConsolidatedTechnicalAnnexView> {
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length === 0) {
      throw new TechnicalAnnexValidationError(
        'Debes seleccionar al menos un anexo técnico para imprimir.',
      );
    }

    const consolidated =
      await this.technicalAnnexRepository.findConsolidatedByIds(
        uniqueIds,
        viewerId,
      );
    if (consolidated.ids.length !== uniqueIds.length) {
      const found = new Set(consolidated.ids);
      const missingId = uniqueIds.find((id) => !found.has(id));
      throw new TechnicalAnnexNotFoundError(missingId ?? uniqueIds[0]);
    }
    return consolidated;
  }

  async create(
    viewerId: string,
    input: SaveTechnicalAnnexInput,
  ): Promise<TechnicalAnnexDetailView> {
    const id = await this.technicalAnnexRepository.createWithLock(
      viewerId,
      input,
    );
    return await this.getById(id, viewerId);
  }

  async update(
    id: string,
    viewerId: string,
    input: UpdateTechnicalAnnexInput,
  ): Promise<TechnicalAnnexDetailView> {
    await this.technicalAnnexRepository.updateWithLock(id, viewerId, input);
    return await this.getById(id, viewerId);
  }

  async delete(id: string): Promise<void> {
    await this.technicalAnnexRepository.deleteWithLock(id);
  }
}
