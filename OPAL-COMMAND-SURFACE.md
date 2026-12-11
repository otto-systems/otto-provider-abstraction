# OPAL Command Surface

These commands are registered and dispatched by `otto-command-service`.
OPAL does not expose their CLI or HTTP forms directly.

| Command | Purpose | Parameters |
| --- | --- | --- |
| `provider.list` | List providers | None |
| `provider.health` | Check health | `providerId?` |
| `provider.discover` | Refresh discovery | `refresh?`, `localDefaults?` |
| `provider.capabilities` | List capabilities | `providerId?` |
| `provider.models` | List models | `providerId?` |
| `provider.select` | Select by policy | See selection options below |
| `provider.diagnostics` | Return diagnostics | `providerId?` |
| `provider.execute` | Route execution | See execution contract below |

`provider.select` accepts `capabilities`, `providerId?`, `modelId?`,
`excludeProviderIds?`, `preferLocal?`, and `maxLatencyMs?`.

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
