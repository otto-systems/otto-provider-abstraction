# OPAL Copilot Instructions

- Follow the OttoSuite ecosystem source-of-truth instructions.
- Route every command through Otto Command Service, then OPAL, then runtime.
- Do not create or own CLI/API transports in this repository.
- Keep vendor-specific endpoints, authentication, and payloads inside provider adapters.
- Expose capability-centric, strongly typed normalized models.
- Use feature-based organization, strict TypeScript, small modules, and DRY helpers.
- Never log credentials, request bodies, response bodies, or secret-bearing URLs.
- Fail explicitly with typed errors; do not silently convert failures to success.
