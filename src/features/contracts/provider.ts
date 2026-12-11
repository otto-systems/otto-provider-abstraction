export const CAPABILITIES = [
  "text-generation",
  "code-generation",
  "reasoning",
  "vision",
  "image-generation",
  "embeddings",
  "tool-calling",
  "transcription",
  "translation"
] as const;

export type Capability = (typeof CAPABILITIES)[number];

export type ProviderKind = "openai-compatible" | "anthropic" | "azure-openai";
export type ProviderOrigin = "local" | "remote" | "configured" | "installed";
export type HealthStatus = "healthy" | "degraded" | "unreachable" | "unknown";

export interface Provider {
  id: string;
  displayName: string;
  kind: ProviderKind;
  origins: ProviderOrigin[];
  capabilities: Capability[];
  modelIds: string[];
  health: Health;
}

export interface Model {
  id: string;
  providerId: string;
  displayName: string;
  capabilities: Capability[];
  contextWindow?: number;
  metadata: Record<string, string | number | boolean>;
}

export interface Health {
  status: HealthStatus;
  checkedAt: string;
  latencyMs: number;
  reachable: boolean;
  message: string;
}

export interface ExecutionMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
}

export interface ToolDefinition {
  name: string;
  description?: string;
  parameters: Record<string, unknown>;
}

export interface ExecutionRequest {
  capability: Capability;
  messages: ExecutionMessage[];
  providerId?: string;
  modelId?: string;
  temperature?: number;
  maxOutputTokens?: number;
  tools?: ToolDefinition[];
  imageUrls?: string[];
  input?: string;
  audio?: {
    base64: string;
    mimeType: string;
    fileName: string;
  };
  dimensions?: { width: number; height: number };
  language?: string;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ExecutionResult {
  providerId: string;
  modelId: string;
  capability: Capability;
  text?: string;
  embedding?: number[];
  imageUrls?: string[];
  toolCalls?: ToolCall[];
  finishReason?: string;
  usage: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  latencyMs: number;
}

export interface ProviderDiagnostic {
  providerId: string;
  status: HealthStatus;
  category: "reachable" | "configuration" | "authentication" | "network" | "contract" | "capability";
  message: string;
  remediation: string[];
}

export interface ProviderDiagnosticsReport {
  generatedAt: string;
  summary: {
    providerCount: number;
    healthy: number;
    degraded: number;
    unreachable: number;
    capabilityCount: number;
  };
  diagnostics: ProviderDiagnostic[];
  observability: {
    component: "opal";
    events: Array<{
      type: "provider.health";
      providerId: string;
      status: HealthStatus;
      latencyMs: number;
      capabilities: Capability[];
    }>;
  };
  debug: {
    command: "provider.diagnostics";
    status: "completed" | "completed-with-failures";
    failures: ProviderDiagnostic[];
  };
  releaseReadiness: {
    ready: boolean;
    recommendation: "READY FOR PROVIDER ROUTING" | "ADDITIONAL PROVIDER CONFIGURATION REQUIRED";
    blockers: string[];
  };
}

export interface SelectionRequest {
  capabilities: Capability[];
  providerId?: string;
  modelId?: string;
  excludeProviderIds?: string[];
  preferLocal?: boolean;
  maxLatencyMs?: number;
}

export interface SelectionDecision {
  providerId: string;
  modelId: string;
  capabilities: Capability[];
  score: number;
  reason: string;
}

export interface ProviderDiscoveryResult {
  providers: Provider[];
  models: Model[];
  diagnostics: ProviderDiagnostic[];
  discoveredAt: string;
}
