import type { FetchLike } from "../contracts/adapter.js";
import { OpalError } from "../contracts/errors.js";
import type {
  Capability,
  ExecutionRequest,
  ExecutionMessage,
  ProviderDiscoveryResult,
  SelectionRequest,
  ToolDefinition
} from "../contracts/provider.js";
import { isCapability, normalizeRequestedCapabilities } from "../capabilities/capability-classifier.js";
import {
  discoverEnvironmentRegistrations,
  type EnvironmentDiscoveryOptions
} from "../discovery/environment-discovery.js";
import type { ProviderRegistration } from "../providers/adapter-registry.js";
import { ProviderRuntime, type ProviderRuntimeOptions } from "../runtime/provider-runtime.js";
import type { ProviderCommandName } from "./command-contracts.js";

export interface ProviderCommandServiceOptions {
  environmentDiscovery?: EnvironmentDiscoveryOptions;
  runtime?: ProviderRuntimeOptions;
  fetcher?: FetchLike;
}

export class ProviderCommandService {
  constructor(readonly runtime: ProviderRuntime) {}

  static async fromEnvironment(options: ProviderCommandServiceOptions = {}): Promise<ProviderCommandService> {
    const registrations = await discoverEnvironmentRegistrations(process.env, options.environmentDiscovery);
    return new ProviderCommandService(
      new ProviderRuntime(registrations, options.runtime, options.fetcher)
    );
  }

  static fromRegistrations(
    registrations: ProviderRegistration[],
    options: ProviderRuntimeOptions = {},
    fetcher?: FetchLike
  ): ProviderCommandService {
    return new ProviderCommandService(new ProviderRuntime(registrations, options, fetcher));
  }

  async execute(command: ProviderCommandName, params: Record<string, unknown> = {}): Promise<unknown> {
    switch (command) {
      case "provider.list":
        return this.runtime.listProviders();
      case "provider.health":
        return this.runtime.health(optionalString(params, "providerId"));
      case "provider.discover":
        return this.runtime.discover(optionalBoolean(params, "refresh") ?? false);
      case "provider.capabilities":
        return this.runtime.listCapabilities(optionalString(params, "providerId"));
      case "provider.models":
        return this.runtime.listModels(optionalString(params, "providerId"));
      case "provider.select":
        return this.runtime.select(readSelectionRequest(params));
      case "provider.diagnostics":
        return this.runtime.diagnostics(optionalString(params, "providerId"));
      case "provider.execute":
        return this.runtime.execute(readExecutionRequest(params));
    }
  }
}

export async function executeProviderCommand(
  service: ProviderCommandService,
  command: ProviderCommandName,
  params: Record<string, unknown> = {}
): Promise<unknown> {
  return service.execute(command, params);
}

export function summarizeDiscovery(result: ProviderDiscoveryResult): {
  providerCount: number;
  modelCount: number;
  diagnosticCount: number;
  capabilities: Capability[];
} {
  return {
    providerCount: result.providers.length,
    modelCount: result.models.length,
    diagnosticCount: result.diagnostics.length,
    capabilities: [...new Set(result.providers.flatMap((provider) => provider.capabilities))].sort()
  };
}

function readSelectionRequest(params: Record<string, unknown>): SelectionRequest {
  const capabilities = normalizeRequestedCapabilities(requiredStringArray(params, "capabilities"));
  if (capabilities.length === 0) {
    throw commandError("capabilities", "must contain at least one supported capability");
  }
  const providerId = optionalString(params, "providerId");
  const modelId = optionalString(params, "modelId");
  const preferLocal = optionalBoolean(params, "preferLocal");
  const maxLatencyMs = optionalNumber(params, "maxLatencyMs");
  return {
    capabilities,
    ...(providerId ? { providerId } : {}),
    ...(modelId ? { modelId } : {}),
    ...(preferLocal !== undefined ? { preferLocal } : {}),
    ...(maxLatencyMs !== undefined ? { maxLatencyMs } : {}),
    ...(Array.isArray(params["excludeProviderIds"]) ? { excludeProviderIds: requiredStringArray(params, "excludeProviderIds") } : {})
  };
}

function readExecutionRequest(params: Record<string, unknown>): ExecutionRequest {
  const capability = requiredString(params, "capability");
  if (!isCapability(capability)) {
    throw commandError("capability", "must be a supported OPAL capability");
  }
  const messages = readMessages(params["messages"]);
  const providerId = optionalString(params, "providerId");
  const modelId = optionalString(params, "modelId");
  const temperature = optionalNumber(params, "temperature");
  const maxOutputTokens = optionalNumber(params, "maxOutputTokens");
  const input = optionalString(params, "input");
  const language = optionalString(params, "language");
  const audio = readAudio(params["audio"]);
  const dimensions = readDimensions(params["dimensions"]);
  return {
    capability,
    messages,
    ...(providerId ? { providerId } : {}),
    ...(modelId ? { modelId } : {}),
    ...(temperature !== undefined ? { temperature } : {}),
    ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
    ...(input ? { input } : {}),
    ...(language ? { language } : {}),
    ...(Array.isArray(params["tools"]) ? { tools: readTools(params["tools"]) } : {}),
    ...(Array.isArray(params["imageUrls"]) ? { imageUrls: requiredStringArray(params, "imageUrls") } : {}),
    ...(audio ? { audio } : {}),
    ...(dimensions ? { dimensions } : {})
  };
}

function readMessages(value: unknown): ExecutionMessage[] {
  if (!Array.isArray(value) || value.length === 0) throw commandError("messages", "must be a non-empty array");
  return value.map((entry, index) => {
    if (!entry || typeof entry !== "object") throw commandError(`messages[${index}]`, "must be an object");
    const record = entry as Record<string, unknown>;
    const role = record["role"];
    const content = record["content"];
    if (!["system", "user", "assistant", "tool"].includes(String(role)) || typeof content !== "string") {
      throw commandError(`messages[${index}]`, "must contain a supported role and string content");
    }
    return {
      role: role as ExecutionMessage["role"],
      content,
      ...(typeof record["name"] === "string" ? { name: record["name"] } : {})
    };
  });
}

function readTools(values: unknown[]): ToolDefinition[] {
  return values.map((entry, index) => {
    if (!entry || typeof entry !== "object") throw commandError(`tools[${index}]`, "must be an object");
    const record = entry as Record<string, unknown>;
    if (typeof record["name"] !== "string") throw commandError(`tools[${index}].name`, "must be a string");
    return {
      name: record["name"],
      ...(typeof record["description"] === "string" ? { description: record["description"] } : {}),
      parameters: record["parameters"] && typeof record["parameters"] === "object"
        ? record["parameters"] as Record<string, unknown>
        : {}
    };
  });
}

function readAudio(value: unknown): ExecutionRequest["audio"] {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object") throw commandError("audio", "must be an object");
  const record = value as Record<string, unknown>;
  if (
    typeof record["base64"] !== "string"
    || typeof record["mimeType"] !== "string"
    || typeof record["fileName"] !== "string"
  ) {
    throw commandError("audio", "must contain base64, mimeType, and fileName");
  }
  return { base64: record["base64"], mimeType: record["mimeType"], fileName: record["fileName"] };
}

function readDimensions(value: unknown): ExecutionRequest["dimensions"] {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object") throw commandError("dimensions", "must be an object");
  const record = value as Record<string, unknown>;
  if (typeof record["width"] !== "number" || typeof record["height"] !== "number") {
    throw commandError("dimensions", "must contain numeric width and height");
  }
  return { width: record["width"], height: record["height"] };
}

function requiredString(params: Record<string, unknown>, key: string): string {
  const value = optionalString(params, key);
  if (!value) throw commandError(key, "is required");
  return value;
}

function requiredStringArray(params: Record<string, unknown>, key: string): string[] {
  const value = params[key];
  if (!Array.isArray(value) || !value.every((entry) => typeof entry === "string")) {
    throw commandError(key, "must be an array of strings");
  }
  return value;
}

function optionalString(params: Record<string, unknown>, key: string): string | undefined {
  const value = params[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw commandError(key, "must be a string");
  return value;
}

function optionalNumber(params: Record<string, unknown>, key: string): number | undefined {
  const value = params[key];
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) throw commandError(key, "must be a finite number");
  return value;
}

function optionalBoolean(params: Record<string, unknown>, key: string): boolean | undefined {
  const value = params[key];
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") throw commandError(key, "must be a boolean");
  return value;
}

function commandError(field: string, message: string): OpalError {
  return new OpalError(`Invalid command parameter '${field}': ${message}`, "invalid-command-parameters");
}
