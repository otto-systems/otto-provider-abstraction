import type { AdapterConfig, FetchLike, ProviderAdapter } from "../../contracts/adapter.js";
import { ProviderRequestError } from "../../contracts/errors.js";
import type { ExecutionRequest, ExecutionResult, Health, Model, ToolCall } from "../../contracts/provider.js";
import { classifyModelCapabilities } from "../../capabilities/capability-classifier.js";
import { elapsedSince, requestJson } from "../../shared/http.js";

const ANTHROPIC_VERSION = "2023-06-01";

export class AnthropicAdapter implements ProviderAdapter {
  readonly kind = "anthropic" as const;
  readonly providerId: string;
  private readonly config: AdapterConfig;
  private readonly fetcher: FetchLike;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: AdapterConfig, fetcher: FetchLike = fetch) {
    this.config = config;
    this.fetcher = fetcher;
    this.providerId = config.providerId;
    this.baseUrl = config.baseUrl.replace(/\/+$/, "").replace(/\/v1$/, "") + "/v1";
    this.timeoutMs = config.timeoutMs ?? 10_000;
  }

  async discoverModels(): Promise<Model[]> {
    const { payload } = await requestJson(
      this.fetcher,
      this.providerId,
      `${this.baseUrl}/models`,
      { method: "GET", headers: this.headers() },
      this.timeoutMs
    );
    return readArray(payload, "data")
      .map((record) => ({
        id: typeof record["id"] === "string" ? record["id"] : "",
        providerId: this.providerId,
        displayName: typeof record["display_name"] === "string" ? record["display_name"] : String(record["id"] ?? ""),
        capabilities: classifyModelCapabilities(String(record["id"] ?? "")),
        metadata: {}
      }))
      .filter((model) => model.id.length > 0);
  }

  async healthCheck(): Promise<Health> {
    const startedAt = Date.now();
    try {
      await this.discoverModels();
      return {
        status: "healthy",
        checkedAt: new Date().toISOString(),
        latencyMs: elapsedSince(startedAt),
        reachable: true,
        message: "Anthropic model endpoint reachable."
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
    const startedAt = Date.now();
    if (!this.supportsCapability(request)) {
      throw new ProviderRequestError(`Unsupported execution capability: ${request.capability}`, this.providerId);
    }
    const system = request.messages.filter((message) => message.role === "system").map((message) => message.content).join("\n\n");
    const body = {
      model: modelId,
      max_tokens: request.maxOutputTokens ?? 4096,
      ...(system ? { system } : {}),
      messages: request.messages
        .filter((message) => message.role !== "system")
        .map((message) => ({
          role: message.role === "assistant" ? "assistant" : "user",
          content: normalizeContent(message.content, message === request.messages.at(-1) ? request.imageUrls : undefined)
        })),
      ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      ...(request.tools?.length
        ? {
            tools: request.tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              input_schema: tool.parameters
            }))
          }
        : {})
    };
    const { payload } = await requestJson(
      this.fetcher,
      this.providerId,
      `${this.baseUrl}/messages`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(body)
      },
      this.timeoutMs
    );
    return normalizeResult(this.providerId, modelId, request, payload, elapsedSince(startedAt));
  }

  private supportsCapability(request: ExecutionRequest): boolean {
    return !["embeddings", "image-generation", "transcription"].includes(request.capability);
  }

  private headers(): Record<string, string> {
    return {
      "content-type": "application/json",
      "anthropic-version": this.config.apiVersion ?? ANTHROPIC_VERSION,
      ...(this.config.credential ? { "x-api-key": this.config.credential } : {})
    };
  }
}

function normalizeContent(text: string, imageUrls?: string[]): unknown {
  if (!imageUrls?.length) return text;
  return [
    { type: "text", text },
    ...imageUrls.map((url) => ({
      type: "image",
      source: { type: "url", url }
    }))
  ];
}

function normalizeResult(
  providerId: string,
  modelId: string,
  request: ExecutionRequest,
  payload: unknown,
  latencyMs: number
): ExecutionResult {
  const text: string[] = [];
  const toolCalls: ToolCall[] = [];
  for (const block of readArray(payload, "content")) {
    if (block["type"] === "text" && typeof block["text"] === "string") text.push(block["text"]);
    if (
      block["type"] === "tool_use"
      && typeof block["id"] === "string"
      && typeof block["name"] === "string"
    ) {
      toolCalls.push({ id: block["id"], name: block["name"], arguments: asRecord(block["input"]) });
    }
  }
  const usage = asRecord(asRecord(payload)["usage"]);
  const inputTokens = typeof usage["input_tokens"] === "number" ? usage["input_tokens"] : undefined;
  const outputTokens = typeof usage["output_tokens"] === "number" ? usage["output_tokens"] : undefined;
  return {
    providerId,
    modelId,
    capability: request.capability,
    text: text.join("\n"),
    ...(toolCalls.length ? { toolCalls } : {}),
    ...(typeof asRecord(payload)["stop_reason"] === "string" ? { finishReason: String(asRecord(payload)["stop_reason"]) } : {}),
    usage: {
      ...(inputTokens !== undefined ? { inputTokens } : {}),
      ...(outputTokens !== undefined ? { outputTokens } : {}),
      ...(inputTokens !== undefined && outputTokens !== undefined ? { totalTokens: inputTokens + outputTokens } : {})
    },
    latencyMs
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function readArray(value: unknown, key: string): Array<Record<string, unknown>> {
  const array = asRecord(value)[key];
  return Array.isArray(array) ? array.filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object") : [];
}
