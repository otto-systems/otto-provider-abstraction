import type { FetchLike, ProviderAdapter } from "../contracts/adapter.js";
import type {
  Health,
  Model,
  Provider,
  ProviderDiagnostic,
  ProviderDiscoveryResult
} from "../contracts/provider.js";
import { ProviderRequestError } from "../contracts/errors.js";
import { capabilitiesFromModels } from "../capabilities/capability-classifier.js";
import { createAdapter, type ProviderRegistration } from "../providers/adapter-registry.js";

export interface AdapterEntry {
  registration: ProviderRegistration;
  adapter: ProviderAdapter;
}

export class DiscoveryService {
  private readonly entries: AdapterEntry[];

  constructor(registrations: ProviderRegistration[], fetcher?: FetchLike) {
    this.entries = registrations.map((registration) => ({
      registration,
      adapter: createAdapter(registration, fetcher)
    }));
  }

  entriesById(): ReadonlyMap<string, AdapterEntry> {
    return new Map(this.entries.map((entry) => [entry.registration.providerId, entry]));
  }

  async discover(): Promise<ProviderDiscoveryResult> {
    const results = await Promise.all(this.entries.map(async (entry) => this.discoverEntry(entry)));
    return {
      providers: results.map((result) => result.provider),
      models: results.flatMap((result) => result.models),
      diagnostics: results.flatMap((result) => result.diagnostics),
      discoveredAt: new Date().toISOString()
    };
  }

  async checkHealth(providerId?: string): Promise<Array<{ provider: Provider; health: Health }>> {
    const entries = providerId
      ? this.entries.filter((entry) => entry.registration.providerId === providerId)
      : this.entries;
    if (providerId && entries.length === 0) return [];
    const checked = await Promise.all(entries.map(async (entry) => {
      const health = await entry.adapter.healthCheck();
      const models = health.status === "healthy" ? await entry.adapter.discoverModels().catch(() => []) : [];
      return {
        provider: toProvider(entry.registration, models, health),
        health
      };
    }));
    return checked;
  }

  private async discoverEntry(entry: AdapterEntry): Promise<{
    provider: Provider;
    models: Model[];
    diagnostics: ProviderDiagnostic[];
  }> {
    const health = await entry.adapter.healthCheck();
    if (health.status === "unreachable" || health.status === "degraded") {
      return {
        provider: toProvider(entry.registration, [], health),
        models: [],
        diagnostics: [toDiagnostic(entry.registration.providerId, health.message)]
      };
    }
    try {
      const models = await entry.adapter.discoverModels();
      return {
        provider: toProvider(entry.registration, models, health),
        models,
        diagnostics: models.length === 0 ? [emptyModelDiagnostic(entry.registration.providerId)] : []
      };
    } catch (error) {
      const discoveryHealth: Health = { ...health, status: "degraded", message: error instanceof Error ? error.message : String(error) };
      return {
        provider: toProvider(entry.registration, [], discoveryHealth),
        models: [],
        diagnostics: [toDiagnostic(entry.registration.providerId, error)]
      };
    }
  }
}

function toProvider(registration: ProviderRegistration, models: Model[], health: Health): Provider {
  return {
    id: registration.providerId,
    displayName: registration.displayName,
    kind: registration.kind,
    origins: [...registration.origins].sort(),
    capabilities: capabilitiesFromModels(models),
    modelIds: models.map((model) => model.id).sort(),
    health
  };
}

function toDiagnostic(providerId: string, error: unknown): ProviderDiagnostic {
  const message = error instanceof Error ? error.message : String(error);
  const status = error instanceof ProviderRequestError ? error.status ?? 0 : 0;
  if (status === 401 || status === 403 || /HTTP 40[13]\b/i.test(message)) {
    return {
      providerId,
      status: "degraded",
      category: "authentication",
      message,
      remediation: ["Verify the provider credential and required permissions.", "Rotate the credential if it is expired or revoked."]
    };
  }
  if ((status >= 400 && status < 500) || /HTTP 4\d\d\b/i.test(message)) {
    return {
      providerId,
      status: "degraded",
      category: "contract",
      message,
      remediation: ["Verify the configured provider endpoint.", "Verify the provider API version and deployment/model identifiers."]
    };
  }
  return {
    providerId,
    status: "unreachable",
    category: "network",
    message,
    remediation: ["Verify network reachability and DNS resolution.", "Start the local runtime or unblock the provider firewall."]
  };
}

function emptyModelDiagnostic(providerId: string): ProviderDiagnostic {
  return {
    providerId,
    status: "degraded",
    category: "capability",
    message: "Provider is reachable but exposed no models.",
    remediation: ["Install or deploy at least one model.", "Verify that the configured identity can list models."]
  };
}
