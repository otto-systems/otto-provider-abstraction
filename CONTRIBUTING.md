# Contributing

## Rules

- Preserve the command-service → OPAL → runtime boundary.
- Do not add a CLI, HTTP server, direct API route, or backend framework.
- Keep vendor-specific request, response, authentication, and endpoint logic in
  an adapter.
- Expose normalized capability-centric contracts to consumers.
- Keep features under `src/features` with nearby focused tests.
- Use strict TypeScript and avoid `any` or unnecessary type assertions.
- Isolate network behavior behind `FetchLike`.
- Do not log credentials, request bodies, response bodies, or secret-bearing URLs.
- Add tests for behavior, failure modes, and edge cases.

## Workflow

1. Update contracts before implementation.
2. Implement the smallest end-to-end command-service route.
3. Add focused tests, including provider failure isolation.
4. Run `npm run validate`.
5. Run `npm audit`.
6. Update relevant architecture and release documentation.

Command registrations belong in `otto-command-service`; OPAL defines behavior
and exposes no generated transport.
