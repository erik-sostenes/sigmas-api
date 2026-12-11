import { Injectable } from '@nestjs/common';
import { INBOX_STAGES } from './purchase-request.stages';
import { TechnicalAnnexNotFoundError } from './technical-annex.errors';
import {
  TechnicalAnnexLogicI,
  TechnicalAnnexRepositoryI,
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
    return await this.technicalAnnexRepository.list({
      status: query.status,
      statusGroup: query.statusGroup
        ? INBOX_STAGES.resources[query.statusGroup]
        : undefined,
      search: query.search,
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
