import type {
  ExecutionRequest,
  ExecutionResult,
  Health,
  Model,
  Provider,
  ProviderOrigin
} from "./provider.js";

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>;

export interface AdapterConfig {
  providerId: string;
  displayName: string;
  baseUrl: string;
  origins: ProviderOrigin[];
  timeoutMs?: number;
  credential?: string;
  apiVersion?: string;
  organizationId?: string;
  projectId?: string;
  deploymentIds?: string[];
}

export interface ProviderAdapter {
  readonly providerId: string;
  readonly kind: Provider["kind"];
  discoverModels(): Promise<Model[]>;
  healthCheck(): Promise<Health>;
  execute(request: ExecutionRequest, modelId: string): Promise<ExecutionResult>;
}

export interface AdapterFactory {
  create(config: AdapterConfig, fetcher?: FetchLike): ProviderAdapter;
}
