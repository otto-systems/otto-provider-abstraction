# Otto Provider Abstraction Layer (OPAL)

OPAL discovers, normalizes, monitors, classifies, selects, and routes AI
providers for the Otto ecosystem. Maestro consumes capabilities. OPAL consumes
providers.

## Boundary

```text
Command Service
      ↓
Provider Abstraction (OPAL)
      ↓
Runtime
      ↓
Provider Adapter
```

OPAL does not own a CLI, HTTP server, or API route. Otto Command Service owns
generated surfaces and dispatches `provider.*` commands into this package.
Vendor endpoints, credentials, and request formats remain inside OPAL adapters.

## Supported provider families

- OpenAI-compatible, including OpenAI, Ollama, LM Studio, vLLM, OpenRouter,
  LiteLLM, LocalAI, and compatible custom runtimes
- Anthropic Claude-compatible
- Azure OpenAI

OpenAI-compatible is the preferred adapter path.

## Normalized capabilities

- Text generation
- Code generation
- Reasoning
- Vision
- Image generation
- Embeddings
- Tool calling
- Transcription
- Translation

Consumers request these capabilities instead of vendor names or wire formats.

## Configuration

Configuration is environment-driven. See [`.env.example`](.env.example) for
supported variable names. Secrets are never included in normalized providers,
diagnostics, or execution results.

Local probing is explicit through the `provider.discover` command's
`includeLocalDefaults` parameter. Installed-runtime detection checks `PATH`.

## Package usage

```ts
import { ProviderCommandService } from "@otto/provider-abstraction";

const service = await ProviderCommandService.fromEnvironment();
const decision = await service.execute("provider.select", {
  capabilities: ["text-generation"],
  preferLocal: true
});
```

Application consumers should not call the package directly when a command
exists. They should use Otto Command Service, which performs schema dispatch and
owns exposed CLI/API surfaces.

## Development

```powershell
npm install
npm run validate
```

`npm run validate` runs strict type checking, tests, and the production build.

## Documentation

- [OPAL architecture](OPAL-ARCHITECTURE.md)
- [OPAL command surface](OPAL-COMMAND-SURFACE.md)
- [Maestro integration plan](OPAL-INTEGRATION-PLAN.md)
- [Validation report](OPAL-VALIDATION-REPORT.md)
- [Agent guide](AI_AGENT.md)

## License

MIT
