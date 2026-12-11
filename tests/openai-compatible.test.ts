import { describe, expect, it, vi } from "vitest";
import type { FetchLike } from "../src/index.js";
import { OpenAICompatibleAdapter } from "../src/index.js";

describe("OpenAICompatibleAdapter", () => {
  it("discovers and classifies normalized models", async () => {
    const fetcher = vi.fn<FetchLike>(async () => jsonResponse({
      data: [
        { id: "gpt-4o" },
        { id: "text-embedding-3-large" },
        { id: "whisper-1" }
      ]
    }));
    const adapter = new OpenAICompatibleAdapter({
      providerId: "compatible",
      displayName: "Compatible",
      baseUrl: "https://models.example.test",
      origins: ["configured"]
    }, fetcher);

    const models = await adapter.discoverModels();

    expect(models.find((model) => model.id === "gpt-4o")?.capabilities).toContain("vision");
    expect(models.find((model) => model.id === "text-embedding-3-large")?.capabilities).toEqual(["embeddings"]);
    expect(models.find((model) => model.id === "whisper-1")?.capabilities).toEqual(["transcription"]);
    expect(fetcher).toHaveBeenCalledWith(
      "https://models.example.test/v1/models",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("normalizes chat and tool responses without exposing wire payloads", async () => {
    const fetcher = vi.fn<FetchLike>(async () => jsonResponse({
      choices: [{
        message: {
          content: "done",
          tool_calls: [{
            id: "call-1",
            function: { name: "lookup", arguments: "{\"id\":42}" }
          }]
        },
        finish_reason: "tool_calls"
      }],
      usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 }
    }));
    const adapter = new OpenAICompatibleAdapter({
      providerId: "compatible",
      displayName: "Compatible",
      baseUrl: "https://models.example.test/v1",
      credential: "secret",
      origins: ["remote"]
    }, fetcher);

    const result = await adapter.execute({
      capability: "tool-calling",
      messages: [{ role: "user", content: "find it" }],
      tools: [{ name: "lookup", parameters: { type: "object" } }]
    }, "gpt-4o");

    expect(result).toMatchObject({
      providerId: "compatible",
      modelId: "gpt-4o",
      text: "done",
      toolCalls: [{ id: "call-1", name: "lookup", arguments: { id: 42 } }],
      usage: { inputTokens: 4, outputTokens: 2, totalTokens: 6 }
    });
    const init = fetcher.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer secret");
  });

  it("reports authentication failures as degraded and reachable", async () => {
    const adapter = new OpenAICompatibleAdapter({
      providerId: "compatible",
      displayName: "Compatible",
      baseUrl: "https://models.example.test",
      credential: "bad",
      origins: ["remote"]
    }, async () => jsonResponse({ error: { message: "invalid key" } }, 401));

    const health = await adapter.healthCheck();

    expect(health).toMatchObject({ status: "degraded", reachable: true });
    expect(health.message).toContain("invalid key");
  });

  it("rejects malformed provider contracts instead of returning a success shape", async () => {
    const adapter = new OpenAICompatibleAdapter({
      providerId: "compatible",
      displayName: "Compatible",
      baseUrl: "https://models.example.test",
      origins: ["remote"]
    }, async () => new Response("not-json", { status: 200 }));

    await expect(adapter.discoverModels()).rejects.toMatchObject({
      code: "provider-request-failed",
      providerId: "compatible"
    });
  });
});

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" }
  });
}
