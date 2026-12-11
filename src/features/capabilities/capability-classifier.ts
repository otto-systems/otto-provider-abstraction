import type { Capability } from "../contracts/provider.js";

const RULES: Array<{ capability: Capability; patterns: RegExp[] }> = [
  { capability: "image-generation", patterns: [/\bdall-e\b/i, /\bimagegen\b/i, /stable[- ]diffusion/i, /\bflux\b/i] },
  { capability: "embeddings", patterns: [/embed/i, /text-embedding/i, /bge-/i] },
  { capability: "transcription", patterns: [/whisper/i, /transcri/i, /speech-to-text/i] },
  { capability: "vision", patterns: [/vision/i, /\b4o\b/i, /\b4\.1\b/i, /claude-3/i, /claude-sonnet-4/i, /llava/i, /qwen.*vl/i, /pixtral/i] },
  { capability: "tool-calling", patterns: [/gpt-4/i, /gpt-5/i, /\bo[1-4]\b/i, /claude/i, /llama-3/i, /qwen/i, /mistral/i] },
  { capability: "code-generation", patterns: [/coder/i, /codex/i, /starcoder/i, /deepseek-coder/i, /codestral/i, /qwen.*coder/i] },
  { capability: "reasoning", patterns: [/\breason/i, /\bo[1-4]\b/i, /deepseek-r1/i, /claude.*thinking/i, /qwen.*qwq/i] },
  { capability: "translation", patterns: [/translat/i, /nllb/i, /seamless/i] }
];

const GENERATIVE_MODEL_MARKERS = [/gpt/i, /claude/i, /llama/i, /mistral/i, /mixtral/i, /gemma/i, /qwen/i, /phi/i, /deepseek/i, /command-r/i, /tinyllama/i];

export function classifyModelCapabilities(modelId: string): Capability[] {
  const capabilities = new Set<Capability>();
  for (const rule of RULES) {
    if (rule.patterns.some((pattern) => pattern.test(modelId))) capabilities.add(rule.capability);
  }

  const specialized = capabilities.has("embeddings") || capabilities.has("transcription") || capabilities.has("image-generation") || capabilities.has("translation");
  if (!specialized && GENERATIVE_MODEL_MARKERS.some((pattern) => pattern.test(modelId))) {
    capabilities.add("text-generation");
  }

  if (capabilities.has("code-generation")) capabilities.add("text-generation");
  if (capabilities.has("reasoning")) capabilities.add("text-generation");
  return [...capabilities].sort();
}

export function capabilitiesFromModels(models: Array<{ capabilities: Capability[] }>): Capability[] {
  return [...new Set(models.flatMap((model) => model.capabilities))].sort();
}

export function normalizeRequestedCapabilities(capabilities: readonly string[]): Capability[] {
  const aliases: Record<string, Capability> = {
    text: "text-generation",
    chat: "text-generation",
    coding: "code-generation",
    code: "code-generation",
    tools: "tool-calling",
    audio: "transcription",
    embedding: "embeddings",
    image: "image-generation"
  };

  return [...new Set(capabilities.map((capability) => aliases[capability] ?? capability))]
    .filter((capability): capability is Capability => isCapability(capability))
    .sort();
}

export function isCapability(value: string): value is Capability {
  return value === "text-generation"
    || value === "code-generation"
    || value === "reasoning"
    || value === "vision"
    || value === "image-generation"
    || value === "embeddings"
    || value === "tool-calling"
    || value === "transcription"
    || value === "translation";
}
