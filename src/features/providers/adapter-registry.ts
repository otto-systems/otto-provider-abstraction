import type { AdapterConfig, FetchLike, ProviderAdapter } from "../contracts/adapter.js";
import { InvalidProviderConfigurationError } from "../contracts/errors.js";
import { AnthropicAdapter } from "./anthropic/adapter.js";
import { AzureOpenAIAdapter } from "./azure-openai/adapter.js";
import { OpenAICompatibleAdapter } from "./openai-compatible/adapter.js";

export type AdapterKind = "openai-compatible" | "anthropic" | "azure-openai";

export interface ProviderRegistration extends AdapterConfig {
  kind: AdapterKind;
}

export function createAdapter(registration: ProviderRegistration, fetcher?: FetchLike): ProviderAdapter {
  validateRegistration(registration);
  switch (registration.kind) {
    case "openai-compatible":
      return new OpenAICompatibleAdapter(registration, fetcher);
    case "anthropic":
      return new AnthropicAdapter(registration, fetcher);
    case "azure-openai":
      return new AzureOpenAIAdapter(registration, fetcher);
  }
}

function validateRegistration(registration: ProviderRegistration): void {
  if (!registration.providerId.trim()) {
    throw new InvalidProviderConfigurationError("Provider id cannot be empty.");
  }
  if (!registration.displayName.trim()) {
    throw new InvalidProviderConfigurationError("Provider display name cannot be empty.", registration.providerId);
  }
  try {
    const url = new URL(registration.baseUrl);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("Unsupported protocol");
  } catch {
    throw new InvalidProviderConfigurationError("Provider base URL must use HTTP or HTTPS.", registration.providerId);
  }
}
