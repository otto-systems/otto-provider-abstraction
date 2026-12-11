# OPAL Command Surface

These commands are registered and dispatched by `otto-command-service`.
OPAL does not expose their CLI or HTTP forms directly.

| Command | Purpose | Parameters |
|---|---|---|
| `provider.list` | List normalized providers and health | none |
| `provider.health` | Run provider health checks | `providerId?` |
| `provider.discover` | Refresh provider/model discovery | `refresh?`, `includeLocalDefaults?` |
| `provider.capabilities` | List available normalized capabilities | `providerId?` |
| `provider.models` | List normalized models | `providerId?` |
| `provider.select` | Select by capabilities and policy | `capabilities`, `providerId?`, `modelId?`, `excludeProviderIds?`, `preferLocal?`, `maxLatencyMs?` |
| `provider.diagnostics` | Return health, debug, observability, and readiness diagnostics | `providerId?` |
| `provider.execute` | Route a normalized execution request | execution contract, including capability and messages |

## `provider.execute`

The execution request accepts:

- normalized `capability`
- normalized chat `messages`
- optional provider/model hints
- generation controls
- normalized tool definitions
- image URLs
- generic input
- audio base64 for transcription
- image dimensions
- language hint

The normalized result may contain text, embeddings, image URLs, tool calls,
finish reason, token usage, latency, provider id, and model id.

## Schema ownership

Otto Command Service stores JSON schemas and maps each command to the OPAL
handler. Its surface generators derive CLI and API surfaces from those schemas.
No command-specific CLI parser or REST endpoint is implemented in OPAL.

## Permissions

Command schemas use least-privilege provider permissions: read, health,
discover, select, diagnostics, and execute.
