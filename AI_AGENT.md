# AI Agent Guide

OPAL owns AI provider discovery, normalization, health, capability mapping,
selection, and execution routing for the Otto ecosystem.

## Non-negotiable boundaries

1. Commands enter through Otto Command Service.
2. Command Service calls OPAL command handlers.
3. OPAL handlers call the internal runtime.
4. Vendor request and authentication details remain inside OPAL adapters.
5. Consumers use capabilities and normalized contracts, not provider wire formats.
6. Do not add a CLI, HTTP server, REST framework, database, or direct transport.

## Development

- Keep features co-located under `src/features`.
- Preserve strict TypeScript and explicit types.
- Isolate network behavior behind `FetchLike`.
- Add focused tests for behavior and failure modes.
- Run `npm run validate` before delivery.
