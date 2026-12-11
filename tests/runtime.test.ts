import { describe, expect, it } from "vitest";
import type { FetchLike } from "../src/index.js";
import { NoProviderMatchError, ProviderCommandService } from "../src/index.js";

describe("ProviderRuntime", () => {
  it("isolates failed discovery, selects by capability, and routes execution", async () => {
    const fetcher = createFetcher();
    const service = ProviderCommandService.fromRegistrations([
      {
        providerId: "local",
        displayName: "Local",
        kind: "openai-compatible",
        baseUrl: "https://local.example.test",
        origins: ["local", "configured"]
      },
      {
        providerId: "failing",
        displayName: "Failing",
        kind: "openai-compatible",
        baseUrl: "https://failing.example.test",
        origins: ["remote"]
      }
    ], {}, fetcher);

    const discovery = await service.execute("provider.discover");
    const selected = await service.execute("provider.select", {
      capabilities: ["code-generation"],
      preferLocal: true
    });
    const result = await service.execute("provider.execute", {
      capability: "code-generation",
      messages: [{ role: "user", content: "write code" }]
    });
    const report = await service.execute("provider.diagnostics");

    expect(discovery).toMatchObject({
      providers: expect.arrayContaining([
        expect.objectContaining({ id: "local", health: expect.objectContaining({ status: "healthy" }) }),
        expect.objectContaining({ id: "failing", health: expect.objectContaining({ status: "degraded" }) })
      ]),
      diagnostics: [expect.objectContaining({ providerId: "failing", category: "authentication" })]
    });
    expect(selected).toMatchObject({ providerId: "local", modelId: "qwen-coder" });
    expect(result).toMatchObject({ providerId: "local", modelId: "qwen-coder", text: "implementation" });
    expect(report).toMatchObject({
      summary: { providerCount: 2, healthy: 1, degraded: 1, capabilityCount: 3 },
      observability: { component: "opal" },
      debug: { command: "provider.diagnostics", status: "completed-with-failures" },
      releaseReadiness: { ready: false }
    });
  });

  it("returns explicit errors for unsupported capabilities and invalid command parameters", async () => {
    const service = ProviderCommandService.fromRegistrations([{
      providerId: "local",
      displayName: "Local",
      kind: "openai-compatible",
      baseUrl: "https://local.example.test",
      origins: ["local"]
    }], {}, createFetcher());

    await expect(service.execute("provider.select", { capabilities: ["image-generation"] }))
      .rejects.toBeInstanceOf(NoProviderMatchError);
    await expect(service.execute("provider.execute", {
      capability: "not-a-capability",
      messages: [{ role: "user", content: "hello" }]
    })).rejects.toMatchObject({ code: "invalid-command-parameters" });
  });
});

function createFetcher(): FetchLike {
  return async (input) => {
    const url = String(input);
    if (url.startsWith("https://failing.example.test")) {
      return new Response(JSON.stringify({ error: { message: "invalid key" } }), { status: 401 });
    }
    if (url.endsWith("/models")) {
      return new Response(JSON.stringify({ data: [{ id: "qwen-coder" }] }), { status: 200 });
    }
    if (url.endsWith("/chat/completions")) {
      return new Response(JSON.stringify({
        choices: [{ message: { content: "implementation" }, finish_reason: "stop" }]
      }), { status: 200 });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };
}
