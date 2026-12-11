import { describe, expect, it, vi } from "vitest";
import type { FetchLike } from "../src/index.js";
import { AzureOpenAIAdapter } from "../src/index.js";

describe("AzureOpenAIAdapter", () => {
  it("uses configured deployments and maps Azure execution into OpenAI wire translation", async () => {
    const fetcher = vi.fn<FetchLike>(async (input) => {
      const url = String(input);
      if (!url.includes("chat/completions")) {
        throw new Error(`Unexpected URL: ${url}`);
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: "azure answer" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 }
      }), { status: 200 });
    });
    const adapter = new AzureOpenAIAdapter({
      providerId: "azure-openai",
      displayName: "Azure",
      baseUrl: "https://opal.openai.azure.com",
      apiVersion: "2024-10-21",
      credential: "azure-secret",
      deploymentIds: ["gpt-4o"],
      origins: ["configured", "remote"]
    }, fetcher);

    const models = await adapter.discoverModels();
    const result = await adapter.execute({
      capability: "text-generation",
      messages: [{ role: "user", content: "hello" }]
    }, "gpt-4o");

    expect(models).toHaveLength(1);
    expect(result.text).toBe("azure answer");
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(
      "https://opal.openai.azure.com/openai/deployments/gpt-4o/chat/completions?api-version=2024-10-21"
    );
    const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
    expect(headers.get("api-key")).toBe("azure-secret");
    expect(headers.get("authorization")).toBeNull();
  });

  it("verifies live reachability independently of configured deployments", async () => {
    const fetcher = vi.fn<FetchLike>(async (input) => {
      expect(String(input)).toContain("/openai/models?api-version=2024-10-21");
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });
    const adapter = new AzureOpenAIAdapter({
      providerId: "azure-openai",
      displayName: "Azure",
      baseUrl: "https://opal.openai.azure.com",
      credential: "azure-secret",
      deploymentIds: ["gpt-4o"],
      origins: ["configured", "remote"]
    }, fetcher);

    await expect(adapter.healthCheck()).resolves.toMatchObject({
      status: "healthy",
      reachable: true
    });
  });
});
