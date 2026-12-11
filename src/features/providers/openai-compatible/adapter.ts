import type { AdapterConfig, FetchLike, ProviderAdapter } from "../../contracts/adapter.js";
import { ProviderRequestError } from "../../contracts/errors.js";
import type { ExecutionRequest, ExecutionResult, Health, Model, ToolCall } from "../../contracts/provider.js";
import { classifyModelCapabilities } from "../../capabilities/capability-classifier.js";
import { elapsedSince, requestJson } from "../../shared/http.js";

export class OpenAICompatibleAdapter implements ProviderAdapter {
  readonly kind = "openai-compatible" as const;
  readonly providerId: string;
  private readonly config: AdapterConfig;
  private readonly fetcher: FetchLike;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: AdapterConfig, fetcher: FetchLike = fetch) {
    this.config = config;
    this.fetcher = fetcher;
    this.providerId = config.providerId;
    this.baseUrl = normalizeApiBaseUrl(config.baseUrl);
    this.timeoutMs = config.timeoutMs ?? 10_000;
  }

  async discoverModels(): Promise<Model[]> {
    const { payload } = await requestJson(
      this.fetcher,
      this.providerId,
      `${this.baseUrl}/models`,
      { method: "GET", headers: providerHeaders(this.config) },
      this.timeoutMs
    );
    const records = readArray(payload, "data");
    return records
      .map((record) => String(record["id"] ?? ""))
      .filter((id) => id.length > 0)
      .map((id) => ({
        id,
        providerId: this.providerId,
        displayName: id,
        capabilities: classifyModelCapabilities(id),
        metadata: {}
      }));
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
        message: "Provider model endpoint reachable."
      };
    } catch (error) {
      const status = error instanceof ProviderRequestError && error.status && error.status < 500 ? "degraded" : "unreachable";
      return {
        status,
        checkedAt: new Date().toISOString(),
        latencyMs: elapsedSince(startedAt),
        reachable: error instanceof ProviderRequestError && error.status !== undefined,
        message: error instanceof Error ? error.message : String(error)
      };
    }
  }

  async execute(request: ExecutionRequest, modelId: string): Promise<ExecutionResult> {
    const startedAt = Date.now();
    let endpoint = "/chat/completions";
    let body: Record<string, unknown>;

    if (request.capability === "embeddings") {
      endpoint = "/embeddings";
      body = { model: modelId, input: request.input ?? request.messages.at(-1)?.content ?? "" };
    } else if (request.capability === "image-generation") {
      endpoint = "/images/generations";
      body = {
        model: modelId,
        prompt: request.input ?? request.messages.at(-1)?.content ?? "",
        n: 1,
        ...(request.dimensions ? { size: `${request.dimensions.width}x${request.dimensions.height}` } : {})
      };
    } else if (request.capability === "transcription") {
      return this.executeTranscription(request, modelId, startedAt);
    } else {
      body = {
        model: modelId,
        messages: normalizeOpenAIMessages(request),
        ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
        ...(request.maxOutputTokens !== undefined ? { max_tokens: request.maxOutputTokens } : {}),
        ...(request.tools?.length
          ? {
              tools: request.tools.map((tool) => ({
                type: "function",
                function: {
                  name: tool.name,
                  description: tool.description,
                  parameters: tool.parameters
                }
              }))
            }
          : {})
      };
    }

    const { payload } = await requestJson(
      this.fetcher,
      this.providerId,
      `${this.baseUrl}${endpoint}`,
      {
        method: "POST",
        headers: providerHeaders(this.config),
        body: JSON.stringify(body)
      },
      this.timeoutMs
    );
    return normalizeOpenAIResult(this.providerId, modelId, request, payload, elapsedSince(startedAt));
  }

  private async executeTranscription(
    request: ExecutionRequest,
    modelId: string,
    startedAt: number
  ): Promise<ExecutionResult> {
    if (!request.audio) {
      throw new ProviderRequestError("Transcription requires audio input", this.providerId);
    }
    const form = new FormData();
    form.set("model", modelId);
    form.set("file", new Blob([Buffer.from(request.audio.base64, "base64")], { type: request.audio.mimeType }), request.audio.fileName);
    if (request.language) form.set("language", request.language);
    const { payload } = await requestJson(
      this.fetcher,
      this.providerId,
      `${this.baseUrl}/audio/transcriptions`,
      {
        method: "POST",
        headers: providerHeaders(this.config, true),
        body: form
      },
      this.timeoutMs
    );
    return {
      providerId: this.providerId,
      modelId,
      capability: request.capability,
      text: readString(payload, "text") ?? "",
      usage: {},
      latencyMs: elapsedSince(startedAt)
    };
  }
}

function normalizeApiBaseUrl(value: string): string {
  const normalized = value.replace(/\/+$/, "");
  return normalized.endsWith("/v1") ? normalized : `${normalized}/v1`;
}

function providerHeaders(config: AdapterConfig, form = false): Record<string, string> {
  const headers: Record<string, string> = form ? {} : { "content-type": "application/json" };
  if (config.credential) headers["authorization"] = `Bearer ${config.credential}`;
  if (config.organizationId) headers["OpenAI-Organization"] = config.organizationId;
  if (config.projectId) headers["OpenAI-Project"] = config.projectId;
  return headers;
}

function normalizeOpenAIMessages(request: ExecutionRequest): unknown[] {
  return request.messages.map((message, index) => {
    if (index === request.messages.length - 1 && message.role === "user" && request.imageUrls?.length) {
      return {
        ...message,
        content: [
          { type: "text", text: message.content },
          ...request.imageUrls.map((url) => ({ type: "image_url", image_url: { url } }))
        ]
      };
    }
    return message;
  });
}

function normalizeOpenAIResult(
  providerId: string,
  modelId: string,
  request: ExecutionRequest,
  payload: unknown,
  latencyMs: number
): ExecutionResult {
  if (request.capability === "embeddings") {
    const first = readArray(payload, "data")[0];
    const embedding = first?.["embedding"];
    return {
      providerId,
      modelId,
      capability: request.capability,
      ...(Array.isArray(embedding) && embedding.every((item) => typeof item === "number") ? { embedding } : {}),
      usage: normalizeUsage(payload),
      latencyMs
    };
  }

  if (request.capability === "image-generation") {
    const imageUrls = readArray(payload, "data")
      .map((record) => readString(record, "url"))
      .filter((url): url is string => url !== undefined);
    return {
      providerId,
      modelId,
      capability: request.capability,
      imageUrls,
      usage: {},
      latencyMs
    };
  }

  const choice = readArray(payload, "choices")[0] ?? {};
  const message = asRecord(choice["message"]);
  const content = typeof message["content"] === "string" ? message["content"] : "";
  const toolCalls = readArray(message, "tool_calls").map(normalizeToolCall).filter((call): call is ToolCall => call !== undefined);
  return {
    providerId,
    modelId,
    capability: request.capability,
    text: content,
    ...(toolCalls.length ? { toolCalls } : {}),
    ...(typeof choice["finish_reason"] === "string" ? { finishReason: choice["finish_reason"] } : {}),
    usage: normalizeUsage(payload),
    latencyMs
  };
}

function normalizeToolCall(value: Record<string, unknown>): ToolCall | undefined {
  const fn = asRecord(value["function"]);
  if (typeof value["id"] !== "string" || typeof fn["name"] !== "string") return undefined;
  let args: Record<string, unknown> = {};
  if (typeof fn["arguments"] === "string") {
    try {
      args = asRecord(JSON.parse(fn["arguments"]));
    } catch {
      args = { value: fn["arguments"] };
    }
  }
  return { id: value["id"], name: fn["name"], arguments: args };
}

function normalizeUsage(payload: unknown): ExecutionResult["usage"] {
  const usage = asRecord(asRecord(payload)["usage"]);
  const inputTokens = typeof usage["prompt_tokens"] === "number" ? usage["prompt_tokens"] : undefined;
  const outputTokens = typeof usage["completion_tokens"] === "number" ? usage["completion_tokens"] : undefined;
  const totalTokens = typeof usage["total_tokens"] === "number" ? usage["total_tokens"] : undefined;
  return {
    ...(inputTokens !== undefined ? { inputTokens } : {}),
    ...(outputTokens !== undefined ? { outputTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {})
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function readArray(value: unknown, key: string): Array<Record<string, unknown>> {
  const array = asRecord(value)[key];
  return Array.isArray(array) ? array.filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object") : [];
}

function readString(value: unknown, key: string): string | undefined {
  const result = asRecord(value)[key];
  return typeof result === "string" ? result : undefined;
}
