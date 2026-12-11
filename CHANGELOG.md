# Changelog

## 0.1.1 - 2026-12-10

### Fixed

- Removed consecutive blank lines from the Otto source-of-truth instructions.
- Standardized Markdown line lengths around the OPAL release.
- Updated validation documentation to record the bugfix release.

## 0.1.0 - 2026-12-10

### Added

- Normalized provider, model, capability, health, execution, and diagnostics contracts.
- Environment, local, configured, installed, and remote discovery paths.
- Shared OpenAI-compatible adapter for OpenAI, Ollama, LM Studio, vLLM,
  OpenRouter, LiteLLM, LocalAI, and custom compatible runtimes.
- Anthropic and Azure OpenAI adapters.
- Capability classification, health monitoring, deterministic selection, and
  normalized execution routing.
- Structured observability, debug, failure-analysis, and release-readiness
  diagnostics output.
- Eight `provider.*` command contracts registered in Otto Command Service.
- Architecture, command surface, Maestro migration, and validation documents.
