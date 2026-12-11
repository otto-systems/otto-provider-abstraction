import type { AdapterConfig, FetchLike, ProviderAdapter } from "../../contracts/adapter.js";
import { ProviderRequestError } from "../../contracts/errors.js";
import type { ExecutionRequest, ExecutionResult, Health, Model } from "../../contracts/provider.js";
import { classifyModelCapabilities } from "../../capabilities/capability-classifier.js";
import { elapsedSince, requestJson } from "../../shared/http.js";
import { OpenAICompatibleAdapter } from "../openai-compatible/adapter.js";

export class AzureOpenAIAdapter implements ProviderAdapter {
  readonly kind = "azure-openai" as const;
  readonly providerId: string;
  private readonly config: AdapterConfig;
  private readonly fetcher: FetchLike;
  private readonly endpoint: string;
  private readonly apiVersion: string;
  private readonly timeoutMs: number;

  constructor(config: AdapterConfig, fetcher: FetchLike = fetch) {
    this.config = config;
    this.fetcher = fetcher;
    this.providerId = config.providerId;
    this.endpoint = config.baseUrl.replace(/\/+$/, "");
    this.apiVersion = config.apiVersion ?? "2024-10-21";
    this.timeoutMs = config.timeoutMs ?? 10_000;
  }

  async discoverModels(): Promise<Model[]> {
    if (this.config.deploymentIds?.length) {
      return this.config.deploymentIds.map((deploymentId) => this.toModel(deploymentId));
    }
    const { payload } = await requestJson(
      this.fetcher,
      this.providerId,
      `${this.endpoint}/openai/deployments?api-version=${encodeURIComponent(this.apiVersion)}`,
      { method: "GET", headers: this.headers() },
      this.timeoutMs
    );
    return readArray(payload, "data")
      .map((record) => String(record["id"] ?? record["model"] ?? ""))
      .filter((id) => id.length > 0)
      .map((id) => this.toModel(id));
  }

  async healthCheck(): Promise<Health> {
    const startedAt = Date.now();
    try {
      await requestJson(
        this.fetcher,
        this.providerId,
        `${this.endpoint}/openai/models?api-version=${encodeURIComponent(this.apiVersion)}`,
        { method: "GET", headers: this.headers() },
        this.timeoutMs
      );
      return {
        status: "healthy",
        checkedAt: new Date().toISOString(),
        latencyMs: elapsedSince(startedAt),
        reachable: true,
        message: "Azure OpenAI deployment endpoint reachable."
      };
    } catch (error) {
      return {
        status: error instanceof ProviderRequestError && error.status && error.status < 500 ? "degraded" : "unreachable",
        checkedAt: new Date().toISOString(),
        latencyMs: elapsedSince(startedAt),
        reachable: error instanceof ProviderRequestError && error.status !== undefined,
        message: error instanceof Error ? error.message : String(error)
      };
    }
  }

  async execute(request: ExecutionRequest, modelId: string): Promise<ExecutionResult> {
    const baseUrl = `${this.endpoint}/openai/deployments/${encodeURIComponent(modelId)}`;
    const proxyFetch: FetchLike = (input, init) => {
      const value = typeof input === "string" ? input : input.toString();
      const target = value.replace(/\/v1(?=\/)/, "");
      const separator = target.includes("?") ? "&" : "?";
      return this.fetcher(`${target}${separator}api-version=${encodeURIComponent(this.apiVersion)}`, this.withAzureHeaders(init));
    };
    const { credential: _credential, ...configWithoutCredential } = this.config;
    const adapter = new OpenAICompatibleAdapter(
      {
        ...configWithoutCredential,
        baseUrl: `${baseUrl}/v1`
      },
      proxyFetch
    );
    return adapter.execute(request, modelId);
  }

  private toModel(id: string): Model {
    return {
      id,
      providerId: this.providerId,
      displayName: id,
      capabilities: classifyModelCapabilities(id),
      metadata: { deployment: id }
    };
  }

  private headers(): Record<string, string> {
    return {
      "content-type": "application/json",
      ...(this.config.credential ? { "api-key": this.config.credential } : {})
    };
  }

  private withAzureHeaders(init?: RequestInit): RequestInit {
    const headers = new Headers(init?.headers);
    headers.delete("authorization");
    if (this.config.credential) headers.set("api-key", this.config.credential);
    return { ...init, headers };
  }
}

function readArray(value: unknown, key: string): Array<Record<string, unknown>> {
  if (!value || typeof value !== "object") return [];
  const array = (value as Record<string, unknown>)[key];
  return Array.isArray(array) ? array.filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object") : [];
}
