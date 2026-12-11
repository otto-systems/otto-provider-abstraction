import type { FetchLike } from "../contracts/adapter.js";
import { NoProviderMatchError } from "../contracts/errors.js";
import type {
  Capability,
  ExecutionRequest,
  ExecutionResult,
  Health,
  Provider,
  ProviderDiagnostic,
  ProviderDiscoveryResult,
  ProviderDiagnosticsReport,
  SelectionDecision,
  SelectionRequest
} from "../contracts/provider.js";
import { DiscoveryService } from "../discovery/discovery-service.js";
import { buildProviderDiagnosticsReport } from "../diagnostics/provider-diagnostics.js";
import type { ProviderRegistration } from "../providers/adapter-registry.js";

export interface ProviderRuntimeOptions {
  discoveryTtlMs?: number;
  now?: () => number;
}

export class ProviderRuntime {
  private readonly discovery: DiscoveryService;
  private readonly ttlMs: number;
  private readonly now: () => number;
  private snapshot?: ProviderDiscoveryResult;
  private expiresAt = 0;

  constructor(
    registrations: ProviderRegistration[],
    options: ProviderRuntimeOptions = {},
    fetcher?: FetchLike
  ) {
    this.discovery = new DiscoveryService(registrations, fetcher);
    this.ttlMs = options.discoveryTtlMs ?? 60_000;
    this.now = options.now ?? Date.now;
  }

  async discover(force = false): Promise<ProviderDiscoveryResult> {
    if (!force && this.snapshot && this.now() < this.expiresAt) return this.snapshot;
    this.snapshot = await this.discovery.discover();
    this.expiresAt = this.now() + this.ttlMs;
    return this.snapshot;
  }

  async listProviders(): Promise<Provider[]> {
    return (await this.discover()).providers;
  }

  async listModels(providerId?: string): Promise<ProviderDiscoveryResult["models"]> {
    const models = (await this.discover()).models;
    return providerId ? models.filter((model) => model.providerId === providerId) : models;
  }

  async listCapabilities(providerId?: string): Promise<Capability[]> {
    const providers = (await this.discover()).providers.filter((provider) => !providerId || provider.id === providerId);
    return [...new Set(providers.flatMap((provider) => provider.capabilities))].sort();
  }

  async health(providerId?: string): Promise<Array<{ provider: Provider; health: Health }>> {
    return this.discovery.checkHealth(providerId);
  }

  async select(request: SelectionRequest): Promise<SelectionDecision> {
    const snapshot = await this.discover();
    const excluded = new Set(request.excludeProviderIds ?? []);
    const candidates = snapshot.models.flatMap((model) => {
      const provider = snapshot.providers.find((entry) => entry.id === model.providerId);
      if (!provider || excluded.has(provider.id)) return [];
      if (provider.health.status === "unreachable") return [];
      if (request.providerId && provider.id !== request.providerId) return [];
      if (request.modelId && model.id !== request.modelId) return [];
      if (request.capabilities.some((capability) => !model.capabilities.includes(capability))) return [];
      if (
        request.maxLatencyMs !== undefined
        && provider.health.latencyMs > request.maxLatencyMs
      ) return [];
      return [{
        provider,
        model,
        score: selectionScore(provider, model.capabilities, request.capabilities, request.preferLocal ?? false)
      }];
    }).sort((left, right) =>
      right.score - left.score
      || left.provider.id.localeCompare(right.provider.id)
      || left.model.id.localeCompare(right.model.id)
    );
    const selected = candidates[0];
    if (!selected) {
      throw new NoProviderMatchError(
        `No provider matched capabilities: ${request.capabilities.join(", ") || "none"}.`
      );
    }
    return {
      providerId: selected.provider.id,
      modelId: selected.model.id,
      capabilities: selected.model.capabilities,
      score: selected.score,
      reason: `Selected capability-matching model ${selected.model.id} from ${selected.provider.displayName}.`
    };
  }

  async execute(request: ExecutionRequest): Promise<ExecutionResult> {
    const selection = await this.select({
      capabilities: [request.capability],
      ...(request.providerId ? { providerId: request.providerId } : {}),
      ...(request.modelId ? { modelId: request.modelId } : {})
    });
    const adapter = this.discovery.entriesById().get(selection.providerId)?.adapter;
    if (!adapter) {
      throw new NoProviderMatchError(`Selected provider is not registered: ${selection.providerId}.`);
    }
    return adapter.execute(request, selection.modelId);
  }

  async diagnostics(providerId?: string): Promise<ProviderDiagnosticsReport> {
    const snapshot = await this.discover();
    return buildProviderDiagnosticsReport(snapshot, providerId);
  }
}

function selectionScore(
  provider: Provider,
  available: Capability[],
  requested: Capability[],
  preferLocal: boolean
): number {
  let score = requested.length * 100;
  score += available.filter((capability) => requested.includes(capability)).length * 10;
  if (provider.health.status === "healthy") score += 50;
  if (provider.health.status === "degraded") score += 10;
  if (provider.health.status === "unreachable") score -= 1_000;
  if (preferLocal && provider.origins.includes("local")) score += 25;
  score -= Math.min(provider.health.latencyMs / 100, 50);
  return Number(score.toFixed(3));
}
