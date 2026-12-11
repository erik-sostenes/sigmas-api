import type {
  CreateProviderInput,
  Provider,
  UpdateProviderInput,
} from './provider.model';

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
}
