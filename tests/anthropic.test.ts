import { describe, expect, it, vi } from "vitest";
import type { FetchLike } from "../src/index.js";
import { AnthropicAdapter } from "../src/index.js";

describe("AnthropicAdapter", () => {
  it("normalizes model, text, tool, and usage contracts", async () => {
    const fetcher = vi.fn<FetchLike>(async (input) => {
      const url = String(input);
      if (url.endsWith("/models")) {
        return response({ data: [{ id: "claude-sonnet-4", display_name: "Claude" }] });
      }
      return response({
        content: [
          { type: "text", text: "answer" },
          { type: "tool_use", id: "tool-1", name: "search", input: { query: "opal" } }
        ],
        stop_reason: "tool_use",
        usage: { input_tokens: 8, output_tokens: 3 }
      });
    });
    const adapter = new AnthropicAdapter({
      providerId: "anthropic",
      displayName: "Claude",
      baseUrl: "https://anthropic.example.test",
      credential: "anthropic-secret",
      origins: ["remote"]
    }, fetcher);

    const models = await adapter.discoverModels();
    const result = await adapter.execute({
      capability: "tool-calling",
      messages: [
        { role: "system", content: "Be concise." },
        { role: "user", content: "Search" }
      ],
      tools: [{ name: "search", parameters: { type: "object" } }]
    }, "claude-sonnet-4");

    expect(models[0]?.capabilities).toEqual(expect.arrayContaining(["text-generation", "vision", "tool-calling"]));
    expect(result).toMatchObject({
      text: "answer",
      toolCalls: [{ id: "tool-1", name: "search", arguments: { query: "opal" } }],
      usage: { inputTokens: 8, outputTokens: 3, totalTokens: 11 }
    });
    const request = fetcher.mock.calls[1]?.[1];
    expect(new Headers(request?.headers).get("x-api-key")).toBe("anthropic-secret");
    const body = JSON.parse(String(request?.body));
    expect(body.system).toBe("Be concise.");
    expect(body.messages).toHaveLength(1);
  });
});

function response(payload: unknown): Response {
  return new Response(JSON.stringify(payload), { status: 200 });
}
