# Maestro OPAL Integration Plan

## Current state

```text
Maestro
  ↓
Provider registry
  ↓
Ollama / provider adapters
  ↓
Vendor runtime
```

Provider discovery, capability classification, health policy, and execution
translation currently live in Maestro provider-registry features. The conductor
also defaults provider selection to `ollama`, which creates orchestration-level
vendor awareness.

## Target state

```text
Maestro
  ↓
Otto Command Service
  ↓
OPAL
  ↓
Normalized adapter
  ↓
Provider runtime
```

Maestro reasons about capabilities, agents, tools, workflows, contexts, and
artifacts. It does not know endpoint paths, authentication headers, model list
shapes, or health protocols.

## Required Maestro changes

### 1. Add capability command client

Replace direct provider-registry adapter calls with command-service execution:

- `provider.discover`
- `provider.capabilities`
- `provider.models`
- `provider.health`
- `provider.select`
- `provider.execute`
- `provider.diagnostics`

Keep command payloads and results typed in Maestro's shared contract layer.

### 2. Remove provider-owned discovery

Migrate local runtime scanning and adapter discovery from:

- `features/provider-registry/services/discovery`
- `features/local-ai-discovery`

Maestro may retain UI projection and node-graph synchronization, but provider
facts must originate from OPAL discovery results.

### 3. Replace adapter factory and provider adapters

Deprecate Maestro's Ollama, OpenAI, Azure OpenAI, LM Studio, and other
provider-wire implementations. Provider-specific imports must not remain in
Maestro after parity validation.

### 4. Make conductor selection capability-first

Change agent nodes from provider defaults such as `providerId: "ollama"` to a
capability request. Send provider/model hints only as optional policy
constraints, never required vendor defaults.

### 5. Preserve routing governance

Map Maestro's health, latency, budget, cooldown, and preferred-provider
policies into OPAL `provider.select` constraints. Add remaining policy fields
to the command contract before removal if a Maestro use case is not represented.

### 6. Update observability and UI

Consume OPAL normalized health, diagnostics, and capability data. Keep provider
ids for display and policy, but make all capability matching provider-neutral.

### 7. Dual-run migration gate

For one release:

1. Execute discovery and selection through Maestro's current registry and OPAL.
2. Compare capability sets, selected resources, and normalized health.
3. Warn on differences and emit debug diagnostics.
4. Switch execution to OPAL after parity passes.
5. Remove Maestro adapters in a separate cleanup release.

## Validation gates

- No Ollama/OpenAI/Anthropic/Azure wire imports remain in Maestro.
- Maestro can list, select, route, and diagnose through command service.
- Preferred and fallback routing remains deterministic.
- Capability-only agent definitions execute without a provider id.
- Provider failure does not block a healthy fallback.
- Observability and release-readiness evidence is produced.
- Command-service and Maestro integration tests pass.

## Rollout

1. Register OPAL dependency in Otto Command Service.
2. Add generated command-service surfaces.
3. Introduce Maestro command client and compatibility bridge.
4. Run dual discovery/selection validation.
5. Route executions through OPAL.
6. Remove Maestro provider adapters and vendor defaults.

Recommended readiness: **READY FOR MAESTRO OPAL INTEGRATION**.
