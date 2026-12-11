# OPAL Architecture

## Purpose

The Otto Provider Abstraction Layer owns provider discovery, normalization,
health, capability classification, diagnostics, selection, and execution
routing. It prevents Maestro and other consumers from depending on provider
wire formats.

## Dependency direction

```text
Maestro / Otto consumer
        ↓
Otto Command Service
        ↓
OPAL command facade
        ↓
Provider runtime
        ↓
OpenAI-compatible | Anthropic | Azure OpenAI adapter
        ↓
Configured provider runtime
```

Only Otto Command Service owns generated CLI and API surfaces. OPAL exposes a
typed command facade for registration and has no `bin`, server, API route, or
transport framework.

## Feature structure

```text
src/
  features/
    capabilities/   Capability normalization
    commands/       Command facade and names
    contracts/      Provider/model/runtime contracts and errors
    diagnostics/    Observability/debug/release-readiness reports
    discovery/      Environment, local, installed, and remote discovery
    providers/      Adapter registry and provider family adapters
    runtime/        Capability selection and execution routing
    shared/         Network boundary helper
```

## Normalized model

Consumers receive:

- `Provider`: stable id, display name, provider kind, origin, capabilities,
  model ids, and normalized health
- `Model`: provider id, model id, display name, capabilities, and safe metadata
- `Capability`: text generation, code generation, reasoning, vision, image
  generation, embeddings, tool calling, transcription, or translation
- `Health`: status, reachability, latency, checked time, and safe message
- `ExecutionRequest` / `ExecutionResult`: provider-neutral inference contract
- `ProviderDiagnostic`: category, remediation, and failure status

Vendor endpoint URLs, API keys, deployment details, and raw provider payloads
are not included in public results. Deployment id is retained only as safe
model metadata for routing.

## Provider adapters

### OpenAI-compatible

The preferred adapter handles `GET /models`, chat completions, embeddings,
image generation, audio transcription, vision content, and tool calling.
Named configurations cover OpenAI, Ollama, LM Studio, vLLM, OpenRouter,
LiteLLM, LocalAI, and generic compatible runtimes.

### Anthropic

The Anthropic adapter translates normalized chat, system, vision, and tool
requests to the Claude-compatible messages contract, lists available models,
checks health, and normalizes usage and tool calls.

### Azure OpenAI

The Azure adapter keeps endpoint, API version, deployment, and `api-key`
details inside the adapter. It translates execution to the OpenAI-compatible
normalizer and verifies live model endpoint reachability even when deployments
are explicitly configured.

## Discovery

Discovery sources are merged by normalized provider id:

- configured: environment variables
- local: explicit default endpoint probes
- installed: executable detection on `PATH`
- remote: configured hosted endpoints

Failures are isolated per provider. One unavailable provider does not prevent
discovery or routing through healthy providers.

## Selection

Selection:

1. Filters by required capabilities, explicit provider/model constraints,
   exclusions, latency, and health.
2. Rejects unreachable providers.
3. Scores capability fit, health, local preference, and latency.
4. Uses provider id and model id as deterministic tie-breakers.

## Diagnostics integrations

`provider.diagnostics` emits a single report consumable by:

- `otto-observability`: normalized `provider.health` events
- `otto-debug-extension`: command status and failure records with remediation
- `otto-release-readiness`: readiness recommendation and blockers

Credentials and vendor wire payloads are excluded.

## Contract governance

OPAL owns TypeScript runtime contracts. Otto Command Service owns the JSON
command contracts and schema-to-handler registrations. This division prevents
contract drift and avoids a second generated transport implementation in OPAL.
