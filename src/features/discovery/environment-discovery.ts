import { access } from "node:fs/promises";
import path from "node:path";
import type { ProviderOrigin } from "../contracts/provider.js";
import type { ProviderRegistration } from "../providers/adapter-registry.js";

export interface EnvironmentDiscoveryOptions {
  includeLocalDefaults?: boolean;
  detectInstalled?: boolean;
}

const LOCAL_CANDIDATES: Array<{
  providerId: string;
  displayName: string;
  baseUrl: string;
  executableNames: string[];
}> = [
  {
    providerId: "ollama",
    displayName: "Local OpenAI-Compatible Runtime",
    baseUrl: "http://127.0.0.1:11434",
    executableNames: ["ollama.exe", "ollama"]
  },
  {
    providerId: "lm-studio",
    displayName: "Local Studio Runtime",
    baseUrl: "http://127.0.0.1:1234",
    executableNames: ["lms.exe", "lms"]
  },
  {
    providerId: "vllm",
    displayName: "Local Inference Server",
    baseUrl: "http://127.0.0.1:8000",
    executableNames: ["vllm.exe", "vllm"]
  },
  {
    providerId: "localai",
    displayName: "Local AI Server",
    baseUrl: "http://127.0.0.1:8080",
    executableNames: ["local-ai.exe", "local-ai"]
  }
];

export async function discoverEnvironmentRegistrations(
  env: NodeJS.ProcessEnv = process.env,
  options: EnvironmentDiscoveryOptions = {}
): Promise<ProviderRegistration[]> {
  const registrations: ProviderRegistration[] = [];
  addOpenAICompatible(registrations, env, "openai", "Hosted OpenAI-Compatible", "OPENAI_BASE_URL", "OPENAI_API_KEY", true, "https://api.openai.com/v1");
  addOpenAICompatible(registrations, env, "openai-compatible", "Configured OpenAI-Compatible", "OPENAI_COMPATIBLE_BASE_URL", "OPENAI_COMPATIBLE_API_KEY", true);
  addOpenAICompatible(registrations, env, "openrouter", "Remote Router", "OPENROUTER_BASE_URL", "OPENROUTER_API_KEY", true, "https://openrouter.ai/api/v1");
  addOpenAICompatible(registrations, env, "litellm", "Inference Gateway", "LITELLM_BASE_URL", "LITELLM_API_KEY", true);
  addOpenAICompatible(registrations, env, "ollama", "Local OpenAI-Compatible Runtime", "OLLAMA_HOST", "OLLAMA_API_KEY", false);
  addOpenAICompatible(registrations, env, "lm-studio", "Local Studio Runtime", "LM_STUDIO_BASE_URL", undefined, false, "http://127.0.0.1:1234/v1");
  addOpenAICompatible(registrations, env, "vllm", "Local Inference Server", "VLLM_BASE_URL", "VLLM_API_KEY", false);
  addOpenAICompatible(registrations, env, "localai", "Local AI Server", "LOCALAI_BASE_URL", "LOCALAI_API_KEY", false);

  if (env["ANTHROPIC_API_KEY"] || env["ANTHROPIC_BASE_URL"]) {
    const credential = env["ANTHROPIC_API_KEY"];
    registrations.push({
      providerId: "anthropic",
      displayName: "Claude-Compatible Provider",
      kind: "anthropic",
      baseUrl: env["ANTHROPIC_BASE_URL"] ?? "https://api.anthropic.com",
      ...(credential ? { credential } : {}),
      origins: ["configured", "remote"]
    });
  }

  if (env["AZURE_OPENAI_ENDPOINT"]) {
    const deploymentIds = parseList(env["AZURE_OPENAI_DEPLOYMENTS"]);
    const credential = env["AZURE_OPENAI_API_KEY"];
    const apiVersion = env["AZURE_OPENAI_API_VERSION"];
    registrations.push({
      providerId: "azure-openai",
      displayName: "Managed OpenAI-Compatible Provider",
      kind: "azure-openai",
      baseUrl: env["AZURE_OPENAI_ENDPOINT"],
      ...(credential ? { credential } : {}),
      ...(apiVersion ? { apiVersion } : {}),
      ...(deploymentIds.length ? { deploymentIds } : {}),
      origins: ["configured", "remote"]
    });
  }

  if (options.includeLocalDefaults || env["OPAL_DISCOVERY_PROBE_LOCAL"] === "true") {
    for (const candidate of LOCAL_CANDIDATES) {
      mergeRegistration(registrations, {
        providerId: candidate.providerId,
        displayName: candidate.displayName,
        kind: "openai-compatible",
        baseUrl: candidate.baseUrl,
        origins: ["local"]
      });
    }
  }

  if (options.detectInstalled !== false) {
    for (const candidate of LOCAL_CANDIDATES) {
      if (await isInstalled(candidate.executableNames, env["PATH"] ?? env["Path"] ?? "")) {
        mergeRegistration(registrations, {
          providerId: candidate.providerId,
          displayName: candidate.displayName,
          kind: "openai-compatible",
          baseUrl: candidate.baseUrl,
          origins: ["installed", "local"]
        });
      }
    }
  }

  return registrations;
}

function addOpenAICompatible(
  registrations: ProviderRegistration[],
  env: NodeJS.ProcessEnv,
  providerId: string,
  displayName: string,
  baseUrlVariable: string,
  keyVariable: string | undefined,
  isRemote: boolean,
  fallbackBaseUrl?: string
): void {
  const baseUrl = env[baseUrlVariable] ?? fallbackBaseUrl;
  const credential = keyVariable ? env[keyVariable] : undefined;
  const configured = Boolean(env[baseUrlVariable] || credential);
  if (!baseUrl || !configured) return;
  const origins: ProviderOrigin[] = ["configured", isRemote ? "remote" : "local"];
  mergeRegistration(registrations, {
    providerId,
    displayName,
    kind: "openai-compatible",
    baseUrl,
    ...(credential ? { credential } : {}),
    origins
  });
}

function mergeRegistration(registrations: ProviderRegistration[], incoming: ProviderRegistration): void {
  const existing = registrations.find((entry) => entry.providerId === incoming.providerId);
  if (!existing) {
    registrations.push(incoming);
    return;
  }
  existing.origins = [...new Set([...existing.origins, ...incoming.origins])];
  if (incoming.credential && !existing.credential) existing.credential = incoming.credential;
}

async function isInstalled(executableNames: string[], environmentPath: string): Promise<boolean> {
  const directories = environmentPath.split(path.delimiter).filter(Boolean);
  for (const directory of directories) {
    for (const executableName of executableNames) {
      try {
        await access(path.join(directory, executableName));
        return true;
      } catch {
        // Continue through PATH candidates.
      }
    }
  }
  return false;
}

function parseList(value: string | undefined): string[] {
  return value?.split(",").map((entry) => entry.trim()).filter(Boolean) ?? [];
}
